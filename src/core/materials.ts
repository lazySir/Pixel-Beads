import type { BeadColor, Project } from '../types'
import { PALETTES, STUDIO_COLORS } from '../data/palettes'
import { parseProject } from '../lib/storage'
import { colorSymbol } from './symbols'

export type MaterialSource = 'mard' | 'studio' | 'custom'
export interface MaterialIdentity {
  key: string
  source: MaterialSource
  code: string
  name: string
  hex: string
  beadSize: number
  projectId?: string
  projectName?: string
}
export interface MaterialOptions {
  scope: 'whole' | 'remaining'
  copies: number
  sparePercent: number
}
export interface MaterialRow {
  identity: MaterialIdentity
  colorIds: string[]
  symbols: string[]
  total: number
  completed: number
  remaining: number
  base: number
  required: number
  stock: number | null
  shortage: number | null
}
export interface MaterialPlan {
  options: MaterialOptions
  rows: MaterialRow[]
  totalRequired: number
  knownShortage: number
  unknownCount: number
}
export interface MaterialStock {
  identity: MaterialIdentity
  quantity: number
}
export const MAX_INVENTORY_QUANTITY = 999999

const mard = new Map(
  PALETTES.find((palette) => palette.id === 'mard-221')!.colors.map((color) => [color.id, color]),
)
const studio = new Map(STUDIO_COLORS.map((color) => [color.id, color]))
const fields = ['key', 'source', 'code', 'name', 'hex', 'beadSize']
const customFields = [...fields, 'projectId', 'projectName']
const safeId = /^[A-Za-z0-9_-]{1,80}$/
const safeColorId = /^[A-Za-z0-9_-]{1,40}$/

function invalid(detail: string): never {
  throw new Error(`备料数据无效：${detail}。`)
}
function visibleText(value: unknown, length: number): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= length &&
    !/[\u0000-\u001f\u007f]/.test(value)
  )
}
function identityKey(identity: Omit<MaterialIdentity, 'key'>): string {
  const parts =
    identity.source === 'custom'
      ? [
          'material',
          '1',
          identity.source,
          String(identity.beadSize),
          identity.projectId!,
          identity.code,
          identity.hex.toUpperCase(),
        ]
      : [
          'material',
          '1',
          identity.source,
          String(identity.beadSize),
          identity.code,
          identity.hex.toUpperCase(),
        ]
  return parts.join(':')
}

export function validateMaterialIdentity(value: unknown): MaterialIdentity {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('物料身份格式错误')
  const raw = value as Record<string, unknown>
  const allowed = raw.source === 'custom' ? customFields : fields
  if (
    Object.keys(raw).some((key) => !allowed.includes(key)) ||
    allowed.some((key) => !Object.hasOwn(raw, key))
  )
    invalid('物料身份字段错误')
  if (!['mard', 'studio', 'custom'].includes(String(raw.source))) invalid('物料来源错误')
  if (typeof raw.code !== 'string' || !safeColorId.test(raw.code)) invalid('物料色号错误')
  if (!visibleText(raw.name, 80)) invalid('物料名称错误')
  if (typeof raw.hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(raw.hex)) invalid('物料参考色错误')
  if (
    typeof raw.beadSize !== 'number' ||
    !Number.isFinite(raw.beadSize) ||
    raw.beadSize < 2 ||
    raw.beadSize > 10
  )
    invalid('豆子直径须为 2–10 毫米')
  const identity: Omit<MaterialIdentity, 'key'> = {
    source: raw.source as MaterialSource,
    code: raw.code,
    name: raw.name,
    hex: raw.hex.toUpperCase(),
    beadSize: raw.beadSize,
  }
  if (identity.source === 'custom') {
    if (
      typeof raw.projectId !== 'string' ||
      !safeId.test(raw.projectId) ||
      !visibleText(raw.projectName, 120)
    )
      invalid('自定义物料缺少有效作品身份')
    identity.projectId = raw.projectId
    identity.projectName = raw.projectName
  } else {
    const canonical = (identity.source === 'mard' ? mard : studio).get(identity.code)
    if (
      !canonical ||
      canonical.hex.toUpperCase() !== identity.hex ||
      canonical.name !== identity.name
    )
      invalid('物料与内置色卡不匹配')
  }
  const key = identityKey(identity)
  if (raw.key !== key) invalid('物料编号与身份不匹配')
  return { key, ...identity }
}

export function materialIdentity(project: Project, color: BeadColor): MaterialIdentity {
  const code = color.id.replace(/^(?:clip_\d+_)+/, '')
  const reference = ['mard-221', 'mixed-mard'].includes(project.paletteId)
    ? mard.get(code)
    : ['studio-48', 'studio-64', 'studio-96'].includes(project.paletteId)
      ? studio.get(code)
      : undefined
  const verified = reference && reference.hex.toUpperCase() === color.hex.toUpperCase()
  const identity: Omit<MaterialIdentity, 'key'> = verified
    ? {
        source: ['mard-221', 'mixed-mard'].includes(project.paletteId) ? 'mard' : 'studio',
        code: reference.id,
        name: reference.name,
        hex: reference.hex.toUpperCase(),
        beadSize: project.beadSize,
      }
    : {
        source: 'custom',
        code: color.id,
        name: color.name,
        hex: color.hex.toUpperCase(),
        beadSize: project.beadSize,
        projectId: project.id,
        projectName: project.name,
      }
  return validateMaterialIdentity({ key: identityKey(identity), ...identity })
}

export function planMaterials(
  input: Project,
  options: MaterialOptions,
  entries: readonly MaterialStock[],
): MaterialPlan {
  if (
    !options ||
    !['whole', 'remaining'].includes(options.scope) ||
    !Number.isInteger(options.copies) ||
    options.copies < 1 ||
    options.copies > 100 ||
    !Number.isInteger(options.sparePercent) ||
    options.sparePercent < 0 ||
    options.sparePercent > 100
  )
    invalid('范围、份数或损耗比例超出允许范围')
  const project = parseProject(JSON.stringify(input))
  const stock = new Map<string, number>()
  for (const entry of entries) {
    const identity = validateMaterialIdentity(entry.identity)
    if (
      !Number.isInteger(entry.quantity) ||
      entry.quantity < 0 ||
      entry.quantity > MAX_INVENTORY_QUANTITY ||
      stock.has(identity.key)
    )
      invalid('库存数量错误或物料重复')
    stock.set(identity.key, entry.quantity)
  }
  const completed = new Set(project.completed)
  const counts = new Map<string, { total: number; completed: number }>()
  project.cells.forEach((id, index) => {
    if (id === null) return
    const count = counts.get(id) ?? { total: 0, completed: 0 }
    count.total++
    if (completed.has(index)) count.completed++
    counts.set(id, count)
  })
  const grouped = new Map<string, MaterialRow>()
  for (const color of project.palette) {
    const count = counts.get(color.id)
    if (!count) continue
    const identity = materialIdentity(project, color)
    const row = grouped.get(identity.key) ?? {
      identity,
      colorIds: [],
      symbols: [],
      total: 0,
      completed: 0,
      remaining: 0,
      base: 0,
      required: 0,
      stock: stock.get(identity.key) ?? null,
      shortage: null,
    }
    row.colorIds.push(color.id)
    row.symbols.push(colorSymbol(project.palette, color.id))
    row.total += count.total
    row.completed += count.completed
    grouped.set(identity.key, row)
  }
  const rows = [...grouped.values()]
  for (const row of rows) {
    row.remaining = row.total - row.completed
    row.base = (options.scope === 'whole' ? row.total : row.remaining) * options.copies
    row.required = Math.ceil((row.base * (100 + options.sparePercent)) / 100)
    row.shortage =
      row.required === 0 ? 0 : row.stock === null ? null : Math.max(0, row.required - row.stock)
  }
  return {
    options: { ...options },
    rows,
    totalRequired: rows.reduce((total, row) => total + row.required, 0),
    knownShortage: rows.reduce((total, row) => total + (row.shortage ?? 0), 0),
    unknownCount: rows.filter((row) => row.required > 0 && row.stock === null).length,
  }
}
