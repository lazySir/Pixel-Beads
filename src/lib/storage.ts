import type { BeadColor, Pattern, Project } from '../types'
import { projectAttribution } from './attribution'

const DRAFT_KEY = 'pixel-beads:draft:v1'
const PROJECTS_KEY = 'pixel-beads:library:v2'
const LEGACY_PROJECTS_KEY = 'pixel-beads:projects:v1'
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

export class CorruptDraftError extends Error {
  readonly raw: string

  constructor(raw: string) {
    super('浏览器存稿已损坏，原数据已保留。请下载原始存稿或导出当前作品，再明确选择替换存稿。')
    this.name = 'CorruptDraftError'
    this.raw = raw
  }
}

export class LibraryConflictError extends Error {
  constructor() {
    super(
      '另一页面更改了作品库，本次操作未保存。请重新打开「我的作品」核对最新版本；本页作品仍可导出备份。',
    )
    this.name = 'LibraryConflictError'
  }
}

export function saveDraft(project: Project, expected?: Project | null): void {
  const serialized = serializeProject(project)
  // Even an unconditional save must not erase unreadable original data.
  const current = loadDraft()
  if (expected !== undefined) {
    const actual = current ? serializeProject(current) : null
    const baseline = expected ? serializeProject(expected) : null
    if (actual !== baseline && actual !== serialized) throw new DraftConflictError()
  }
  writeStorage(DRAFT_KEY, serialized)
}

export function loadDraft(): Project | null {
  const raw = readStorage(DRAFT_KEY)
  if (raw === null) return null
  try {
    return parseProject(raw)
  } catch {
    throw new CorruptDraftError(raw)
  }
}

/** Only an explicit user choice may replace the same unreadable original. */
export function replaceCorruptDraft(project: Project, expectedRaw: string): void {
  const serialized = serializeProject(project)
  const raw = readStorage(DRAFT_KEY)
  if (raw === null || raw !== expectedRaw) throw new DraftConflictError()
  let corrupt = false
  try {
    parseProject(raw)
  } catch {
    corrupt = true
  }
  if (!corrupt) throw new Error('现有存稿可以正常读取，无需替换。请重新读取后继续。')
  if (readStorage(DRAFT_KEY) !== raw) throw new DraftConflictError()
  writeStorage(DRAFT_KEY, serialized)
}

export const MAX_DELETED_PROJECTS = 20
const LIBRARY_FORMAT = 'pixel-beads-library'
const LIBRARY_LOCK = 'pixel-beads:library-write'

export type DeletedProject = {
  deletionId: string
  deletedAt: string
  project: Project
}

type ProjectLibrary = {
  format: typeof LIBRARY_FORMAT
  version: 1
  projects: Project[]
  trash: DeletedProject[]
}

function librarySource(): { key: string; raw: string | null } {
  const current = readStorage(PROJECTS_KEY)
  if (current !== null) return { key: PROJECTS_KEY, raw: current }
  return { key: LEGACY_PROJECTS_KEY, raw: readStorage(LEGACY_PROJECTS_KEY) }
}

function validateDeletedProject(value: unknown): DeletedProject {
  const raw = object(value, '回收作品')
  exactKeys(raw, ['deletionId', 'deletedAt', 'project'], '回收作品')
  return {
    deletionId: identifier(raw.deletionId, '回收记录编号'),
    deletedAt: timestamp(raw.deletedAt, '移除时间'),
    project: validateProject(raw.project),
  }
}

function parseCompleteLibrary(raw: string | null): ProjectLibrary {
  try {
    const parsed: unknown = raw === null ? [] : JSON.parse(raw)
    let projects: unknown[]
    let trash: unknown[] = []
    if (Array.isArray(parsed)) {
      projects = parsed
    } else {
      const container = object(parsed, '作品库')
      exactKeys(container, ['format', 'version', 'projects', 'trash'], '作品库')
      if (container.format !== LIBRARY_FORMAT || container.version !== 1) throw new Error()
      if (!Array.isArray(container.projects) || !Array.isArray(container.trash)) throw new Error()
      projects = container.projects
      trash = container.trash
    }
    if (trash.length > MAX_DELETED_PROJECTS) throw new Error()
    const ids = new Set<string>()
    const deletionIds = new Set<string>()
    return {
      format: LIBRARY_FORMAT,
      version: 1,
      projects: projects.map((entry) => {
        const project = validateProject(entry)
        if (ids.has(project.id)) throw new Error()
        ids.add(project.id)
        return project
      }),
      trash: trash.map((entry) => {
        const deleted = validateDeletedProject(entry)
        if (deletionIds.has(deleted.deletionId)) throw new Error()
        deletionIds.add(deleted.deletionId)
        return deleted
      }),
    }
  } catch {
    throw new Error(
      '现有作品库包含损坏或重复的记录，无法安全修改或完整备份。原数据已保留；请导出当前作品备份。',
    )
  }
}

/** Tolerant reading is only for showing accessible projects; never use it for writes. */
export function listProjects(): Project[] {
  const json = librarySource().raw
  if (json === null) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return []
  }
  let raw: unknown = parsed
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const container = parsed as Record<string, unknown>
    if (container.format !== LIBRARY_FORMAT || container.version !== 1) return []
    raw = container.projects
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
      /* A damaged entry must not hide readable works, but it blocks all writes. */
    }
  }
  return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function listDeletedProjects(): DeletedProject[] {
  return parseCompleteLibrary(librarySource().raw).trash.sort((a, b) =>
    b.deletedAt.localeCompare(a.deletedAt),
  )
}

async function changeLibrary<T>(change: (library: ProjectLibrary) => T): Promise<T> {
  if (!globalThis.navigator?.locks?.request) {
    throw new Error(
      '此浏览器暂不支持安全保存作品库。请使用新版浏览器并通过 HTTPS 或本机地址打开；现有作品仍可读取和导出。',
    )
  }
  return navigator.locks.request(LIBRARY_LOCK, { mode: 'exclusive' }, () => {
    const { key, raw } = librarySource()
    const library = parseCompleteLibrary(raw)
    const result = change(library)
    const serialized = JSON.stringify(library)
    // Catch writes from older clients that do not participate in the lock.
    if (
      readStorage(key) !== raw ||
      (key === LEGACY_PROJECTS_KEY && readStorage(PROJECTS_KEY) !== null)
    )
      throw new LibraryConflictError()
    writeStorage(PROJECTS_KEY, serialized)
    return result
  })
}

function freshId(used: Set<string>): string {
  for (let attempt = 0; attempt < 11; attempt++) {
    const id =
      globalThis.crypto?.randomUUID?.() ??
      `project-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    if (!used.has(id)) {
      used.add(id)
      return id
    }
  }
  throw new Error('无法生成独立的作品编号，请重试。')
}

function projectIds(library: ProjectLibrary): Set<string> {
  return new Set([
    ...library.projects.map((project) => project.id),
    ...library.trash.map((entry) => entry.project.id),
  ])
}

export async function saveProject(project: Project, expected?: Project | null): Promise<void> {
  const validated = validateProject(project)
  const baseline = expected ? serializeProject(expected) : null
  await changeLibrary((library) => {
    const existing = library.projects.find((entry) => entry.id === validated.id)
    if (expected !== undefined) {
      const actual = existing ? serializeProject(existing) : null
      if (actual !== baseline && actual !== serializeProject(validated))
        throw new LibraryConflictError()
    } else if (existing && existing.updatedAt > validated.updatedAt) {
      throw new Error('我的作品中已有较新版本，请将本页另存为副本或导出备份。')
    }
    library.projects = [validated, ...library.projects.filter((entry) => entry.id !== validated.id)]
  })
}

/** Removing a work and storing its recovery copy are one atomic storage write. */
export async function deleteProject(id: string, expected: Project): Promise<DeletedProject> {
  const baseline = serializeProject(expected)
  return changeLibrary((library) => {
    const project = library.projects.find((entry) => entry.id === id)
    if (!project || serializeProject(project) !== baseline) throw new LibraryConflictError()
    if (library.trash.length >= MAX_DELETED_PROJECTS) {
      throw new Error('回收站已满 20 件。请先恢复作品或明确永久删除回收作品，再移除新的作品。')
    }
    const deleted = {
      deletionId: freshId(new Set(library.trash.map((entry) => entry.deletionId))),
      deletedAt: new Date().toISOString(),
      project,
    }
    library.projects = library.projects.filter((entry) => entry.id !== id)
    library.trash.unshift(deleted)
    return deleted
  })
}

function expectedDeleted(
  library: ProjectLibrary,
  id: string,
  expected: DeletedProject,
): DeletedProject {
  const entry = library.trash.find((item) => item.deletionId === id)
  if (!entry || JSON.stringify(entry) !== JSON.stringify(expected)) throw new LibraryConflictError()
  return entry
}

export async function restoreDeletedProject(
  deletionId: string,
  expected: DeletedProject,
): Promise<Project> {
  const baseline = validateDeletedProject(expected)
  return changeLibrary((library) => {
    const deleted = expectedDeleted(library, deletionId, baseline)
    let restored = deleted.project
    if (library.projects.some((project) => project.id === restored.id)) {
      const suffix = ' · 恢复副本'
      restored = {
        ...copyProject(
          restored,
          safeDisplayName(restored.name, '未命名作品', 120 - suffix.length) + suffix,
        ),
        id: freshId(projectIds(library)),
      }
    }
    library.projects.unshift(restored)
    library.trash = library.trash.filter((entry) => entry.deletionId !== deletionId)
    return restored
  })
}

export async function purgeDeletedProject(
  deletionId: string,
  expected: DeletedProject,
): Promise<void> {
  const baseline = validateDeletedProject(expected)
  await changeLibrary((library) => {
    expectedDeleted(library, deletionId, baseline)
    library.trash = library.trash.filter((entry) => entry.deletionId !== deletionId)
  })
}

/** A complete backup also includes recycled works as independent ordinary copies. */
function backupProjects(library: ProjectLibrary, draft: Project | null): Project[] {
  const ids = projectIds(library)
  if (draft) ids.add(draft.id)
  const suffix = ' · 回收作品'
  const recycled = library.trash.map(({ project }) => ({
    ...project,
    id: freshId(ids),
    name: safeDisplayName(project.name, '未命名作品', 120 - suffix.length) + suffix,
  }))
  return [...library.projects, ...recycled].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function readLibraryBackupSources(): { projects: Project[]; draft: Project | null } {
  const library = parseCompleteLibrary(librarySource().raw)
  const draft = loadDraft()
  return { projects: backupProjects(library, draft), draft }
}

export type LegacyLibrarySource = {
  hasLegacy: boolean
  raw: string | null
  count: number | null
  projects: Project[] | null
  error: string | null
}

/** Old pages may still write their own key. Expose it for explicit recovery only. */
export function readLegacyLibrarySource(): LegacyLibrarySource {
  const empty: LegacyLibrarySource = {
    hasLegacy: false,
    raw: null,
    count: null,
    projects: null,
    error: null,
  }
  if (readStorage(PROJECTS_KEY) === null) return empty
  const raw = readStorage(LEGACY_PROJECTS_KEY)
  if (raw === null) return empty
  try {
    const projects = backupProjects(parseCompleteLibrary(raw), null)
    return { hasLegacy: true, raw, count: projects.length, projects, error: null }
  } catch {
    return {
      hasLegacy: true,
      raw,
      count: null,
      projects: null,
      error: '旧版作品数据包含损坏或重复的记录，无法生成完整备份。可下载原始数据留存。',
    }
  }
}

/** Validate the whole batch before locking, then add fresh copies in one write. */
export async function importBackupProjects(projects: Project[]): Promise<Project[]> {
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
  return changeLibrary((library) => {
    const ids = projectIds(library)
    validated.forEach((project) => ids.add(project.id))
    const copies = validated.map((project) => ({ ...copyProject(project), id: freshId(ids) }))
    library.projects = [...copies, ...library.projects]
    return copies
  })
}
