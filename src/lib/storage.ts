import type { BeadColor, Pattern, Project } from '../types'
import { projectAttribution } from './attribution'

const DRAFT_KEY = 'pixel-beads:draft:v1'
const PROJECTS_KEY = 'pixel-beads:projects:v1'
const MAX_JSON_BYTES = 2 * 1024 * 1024
export const MAX_BACKUP_PROJECTS = 100
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024
const PROJECT_FIELDS = [
  'id',
  'name',
  'paletteId',
  'width',
  'height',
  'cells',
  'palette',
  'createdAt',
  'updatedAt',
  'completed',
  'beadSize',
]
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/
const SAFE_COLOR_ID = /^[A-Za-z0-9_-]{1,40}$/

function invalid(detail: string): never {
  throw new Error(`项目文件无效：${detail}。`)
}

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(`${label}格式错误`)
  return value as Record<string, unknown>
}

function exactKeys(value: Record<string, unknown>, fields: string[], label: string): void {
  if (
    Object.keys(value).some((key) => !fields.includes(key)) ||
    fields.some((key) => !Object.hasOwn(value, key))
  ) {
    invalid(`${label}字段不完整或包含未知字段`)
  }
}

function text(value: unknown, maxLength: number, label: string): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.trim().length > maxLength ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    invalid(`${label}须为 1–${maxLength} 个可见字符`)
  }
  return value.trim()
}

function identifier(value: unknown, label: string, color = false): string {
  if (typeof value !== 'string' || !(color ? SAFE_COLOR_ID : SAFE_ID).test(value))
    invalid(`${label}只能包含字母、数字、短横线和下划线`)
  return value
}

function timestamp(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    value.length > 32 ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
  )
    invalid(`${label}不是有效时间`)
  const time = new Date(value)
  if (!Number.isFinite(time.getTime()) || time.toISOString() !== value)
    invalid(`${label}不是有效时间`)
  return value
}

function validateProject(value: unknown): Project {
  const raw = object(value, '项目')
  exactKeys(raw, PROJECT_FIELDS, '项目')
  const id = identifier(raw.id, '项目编号')
  const name = text(raw.name, 120, '作品名称')
  const paletteId = identifier(raw.paletteId, '色卡编号')
  const width = raw.width
  const height = raw.height
  if (
    typeof width !== 'number' ||
    !Number.isInteger(width) ||
    width < 8 ||
    width > 128 ||
    typeof height !== 'number' ||
    !Number.isInteger(height) ||
    height < 8 ||
    height > 128
  ) {
    invalid('网格宽高须为 8–128 的整数')
  }
  if (!Array.isArray(raw.palette) || raw.palette.length < 1 || raw.palette.length > 256)
    invalid('色卡须包含 1–256 种颜色')
  const colorIds = new Set<string>()
  const palette: BeadColor[] = raw.palette.map((value) => {
    const color = object(value, '颜色')
    exactKeys(color, ['id', 'name', 'hex'], '颜色')
    const colorId = identifier(color.id, '色号', true)
    if (colorIds.has(colorId)) invalid('色卡包含重复色号')
    colorIds.add(colorId)
    if (typeof color.hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color.hex))
      invalid('颜色须使用六位十六进制色值')
    return { id: colorId, name: text(color.name, 80, '颜色名称'), hex: color.hex }
  })
  if (!Array.isArray(raw.cells) || raw.cells.length !== width * height)
    invalid('格子数量与网格尺寸不符')
  const cells: (string | null)[] = raw.cells.map((cell) => {
    if (cell !== null && (typeof cell !== 'string' || !colorIds.has(cell)))
      invalid('格子引用了不存在的色号')
    return cell as string | null
  })
  if (!Array.isArray(raw.completed) || raw.completed.length > cells.length)
    invalid('拼制进度格式错误')
  const marked = new Set<number>()
  const completed: number[] = raw.completed.map((index) => {
    if (
      typeof index !== 'number' ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= cells.length ||
      cells[index] === null ||
      marked.has(index)
    ) {
      invalid('拼制进度包含空格、重复或越界位置')
    }
    marked.add(index)
    return index
  })
  if (
    typeof raw.beadSize !== 'number' ||
    !Number.isFinite(raw.beadSize) ||
    raw.beadSize < 2 ||
    raw.beadSize > 10
  )
    invalid('拼豆直径须为 2–10 毫米')
  const createdAt = timestamp(raw.createdAt, '创建时间')
  const updatedAt = timestamp(raw.updatedAt, '修改时间')
  if (updatedAt < createdAt) invalid('修改时间不能早于创建时间')
  return {
    id,
    name,
    paletteId,
    width,
    height,
    palette,
    cells,
    completed,
    beadSize: raw.beadSize,
    createdAt,
    updatedAt,
  }
}

export function safeDisplayName(value: string, fallback = '未命名作品', maxLength = 120): string {
  return (
    value
      .replace(/[\s\u0000-\u001f\u007f]+/g, ' ')
      .trim()
      .slice(0, maxLength)
      .trim() || fallback
  )
}

export function projectModifiedAt(project: Project): string {
  return new Date(
    Math.max(Date.now(), Date.parse(project.createdAt), Date.parse(project.updatedAt)),
  ).toISOString()
}

export function createProject(pattern: Pattern, name: string, paletteId = 'custom'): Project {
  const now = new Date().toISOString()
  const id =
    globalThis.crypto?.randomUUID?.() ??
    `project-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return validateProject({
    width: pattern.width,
    height: pattern.height,
    cells: pattern.cells,
    palette: pattern.palette,
    id,
    name: safeDisplayName(name),
    paletteId,
    createdAt: now,
    updatedAt: now,
    completed: [],
    beadSize: 5,
  })
}

export function copyProject(source: Project, name = source.name): Project {
  return validateProject({
    ...createProject(source, name, source.paletteId),
    completed: [...source.completed],
    beadSize: source.beadSize,
  })
}

export function parseProject(json: string): Project {
  if (typeof json !== 'string') invalid('请导入 JSON 文本文件')
  if (json.length > MAX_JSON_BYTES || new TextEncoder().encode(json).byteLength > MAX_JSON_BYTES)
    invalid('文件过大，请使用 2MB 以内的项目文件')
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new Error('无法读取 JSON 文件，请选择 Pixel Beads 导出的项目文件。')
  }
  const raw = object(parsed, '文件')
  if (
    Object.hasOwn(raw, 'format') ||
    Object.hasOwn(raw, 'version') ||
    Object.hasOwn(raw, 'project')
  ) {
    const hasAttribution = Object.hasOwn(raw, 'attribution')
    exactKeys(
      raw,
      ['format', 'version', 'project', ...(hasAttribution ? ['attribution'] : [])],
      '文件',
    )
    if (raw.format !== 'pixel-beads') invalid('这不是 Pixel Beads 项目文件')
    if (raw.version !== 1) invalid('暂不支持此项目文件版本')
    const project = validateProject(raw.project)
    if (hasAttribution) {
      const attribution = object(raw.attribution, '色卡署名')
      const expected = projectAttribution(project)
      if (!expected) invalid('色卡署名与项目不符')
      exactKeys(attribution, Object.keys(expected), '色卡署名')
      for (const [key, value] of Object.entries(expected)) {
        if (key === 'changes') text(attribution[key], 600, '色卡修改说明')
        else if (attribution[key] !== value) invalid('色卡来源或许可信息不符')
      }
    }
    return project
  }
  return validateProject(raw)
}

export function serializeProject(project: Project): string {
  const validated = validateProject(project)
  const attribution = projectAttribution(validated)
  return JSON.stringify(
    {
      format: 'pixel-beads',
      version: 1,
      project: validated,
      ...(attribution ? { attribution } : {}),
    },
    null,
    2,
  )
}

function readStorage(key: string): string | null {
  try {
    return globalThis.localStorage.getItem(key)
  } catch {
    throw new Error('浏览器禁止访问本地存储。请允许此网站保存数据，或先导出项目文件备份。')
  }
}

function writeStorage(key: string, value: string): void {
  try {
    globalThis.localStorage.setItem(key, value)
  } catch {
    throw new Error('本地保存失败，可能是浏览器存储已满或被禁用。请导出项目文件备份后再试。')
  }
}

export class DraftConflictError extends Error {
  constructor() {
    super('另一标签页已更新存稿，本页内容仍保留。请另存副本或导出备份，避免覆盖新稿。')
    this.name = 'DraftConflictError'
  }
}

export function saveDraft(project: Project, expected?: Project | null): void {
  const serialized = serializeProject(project)
  if (expected !== undefined) {
    const current = loadDraft()
    const actual = current ? serializeProject(current) : null
    const baseline = expected ? serializeProject(expected) : null
    if (actual !== baseline && actual !== serialized) throw new DraftConflictError()
  }
  writeStorage(DRAFT_KEY, serialized)
}

export function loadDraft(): Project | null {
  const json = readStorage(DRAFT_KEY)
  if (!json) return null
  try {
    return parseProject(json)
  } catch {
    return null
  }
}

export function listProjects(): Project[] {
  const json = readStorage(PROJECTS_KEY)
  if (!json) return []
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return []
  }
  if (!Array.isArray(raw)) return []
  const projects: Project[] = []
  const seen = new Set<string>()
  for (const entry of raw) {
    try {
      const project = validateProject(entry)
      if (!seen.has(project.id)) {
        projects.push(project)
        seen.add(project.id)
      }
    } catch {
      /* One damaged entry must not prevent opening other saved projects. */
    }
  }
  return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function saveProject(project: Project, expected?: Project | null): void {
  const validated = validateProject(project)
  const current = listProjects()
  const existing = current.find((entry) => entry.id === validated.id)
  if (expected !== undefined) {
    const actual = existing ? serializeProject(existing) : null
    const baseline = expected ? serializeProject(expected) : null
    if (actual !== baseline && actual !== serializeProject(validated))
      throw new DraftConflictError()
  } else if (existing && existing.updatedAt > validated.updatedAt) {
    throw new Error('我的作品中已有较新版本，请将本页另存为副本或导出备份。')
  }
  const projects = current.filter((entry) => entry.id !== validated.id)
  projects.unshift(validated)
  writeStorage(PROJECTS_KEY, JSON.stringify(projects))
}

export function deleteProject(id: string): void {
  writeStorage(PROJECTS_KEY, JSON.stringify(listProjects().filter((project) => project.id !== id)))
}

function parseCompleteLibrary(raw: string | null): Project[] {
  try {
    const existing: unknown = raw === null ? [] : JSON.parse(raw)
    if (!Array.isArray(existing)) throw new Error()
    const ids = new Set<string>()
    return existing.map((entry) => {
      const project = validateProject(entry)
      if (ids.has(project.id)) throw new Error()
      ids.add(project.id)
      return project
    })
  } catch {
    throw new Error(
      '现有作品库包含损坏或重复的记录，无法完整备份或导入。原数据已保留；请逐件打开可读取的作品并导出项目文件。',
    )
  }
}

/** A complete backup must fail visibly instead of silently skipping damaged records. */
export function readLibraryBackupSources(): { projects: Project[]; draft: Project | null } {
  const projects = parseCompleteLibrary(readStorage(PROJECTS_KEY)).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  )
  const rawDraft = readStorage(DRAFT_KEY)
  let draft: Project | null = null
  if (rawDraft !== null) {
    try {
      draft = parseProject(rawDraft)
    } catch {
      throw new Error(
        '浏览器存稿已损坏，无法生成完整备份。原数据已保留；可先使用「导出」保存当前画面的项目文件。',
      )
    }
  }
  return { projects, draft }
}

/** Validate the whole batch, then add fresh copies in a single storage write. */
export function importBackupProjects(projects: Project[]): Project[] {
  if (!Array.isArray(projects) || !projects.length) throw new Error('备份中没有可导入的作品。')
  if (projects.length > MAX_BACKUP_PROJECTS) throw new Error('每次最多导入 100 件作品。')
  const seen = new Set<string>()
  let bytes = 0
  const validated = projects.map((project) => {
    const json = serializeProject(project)
    bytes += new TextEncoder().encode(JSON.stringify(JSON.parse(json))).byteLength
    if (bytes > MAX_BACKUP_BYTES) throw new Error('备份内容过大，最多支持 20 MB。')
    const valid = parseProject(json)
    if (seen.has(valid.id)) throw new Error('备份中的作品编号重复，请检查文件。')
    seen.add(valid.id)
    return valid
  })
  const raw = readStorage(PROJECTS_KEY)
  const current = parseCompleteLibrary(raw)
  const ids = new Set([
    ...current.map((project) => project.id),
    ...validated.map((project) => project.id),
  ])
  const copies = validated.map((project) => {
    let copy = copyProject(project)
    let attempts = 0
    while (ids.has(copy.id)) {
      if (++attempts > 10) throw new Error('无法生成新的作品编号，请重试。')
      copy = copyProject(project)
    }
    ids.add(copy.id)
    return copy
  })
  const merged = JSON.stringify([...copies, ...current])
  if (readStorage(PROJECTS_KEY) !== raw) throw new DraftConflictError()
  writeStorage(PROJECTS_KEY, merged)
  return copies
}
