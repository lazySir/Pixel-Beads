import {
  MAX_INVENTORY_QUANTITY,
  validateMaterialIdentity,
  type MaterialIdentity,
} from '../core/materials'

export { MAX_INVENTORY_QUANTITY } from '../core/materials'
export const INVENTORY_KEY = 'pixel-beads:inventory:v1'
export const MAX_INVENTORY_BYTES = 4 * 1024 * 1024
export const MAX_INVENTORY_ENTRIES = 10000
const LOCK_NAME = 'pixel-beads:inventory-write'

export interface InventoryEntry {
  identity: MaterialIdentity
  quantity: number
  revision: string
  updatedAt: string
}
export interface InventorySnapshot {
  version: 1
  revision: string
  entries: InventoryEntry[]
}
export interface InventoryBackup {
  format: 'pixel-beads-inventory'
  version: 1
  exportedAt: string
  entries: { identity: MaterialIdentity; quantity: number }[]
}
export type InventoryImportMode = 'keep-existing' | 'replace'
export interface InventoryImportPreview {
  added: number
  identical: number
  conflicts: number
}
export class InventoryConflictError extends Error {
  constructor() {
    super('另一标签页已更新库存，本次未保存。请重新读取库存后再修改。')
    this.name = 'InventoryConflictError'
  }
}

function invalid(detail: string): never {
  throw new Error(`库存数据无效：${detail}。原数据已保留。`)
}
function object(value: unknown, fields: string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(`${label}格式错误`)
  const raw = value as Record<string, unknown>
  if (
    Object.keys(raw).some((key) => !fields.includes(key)) ||
    fields.some((key) => !Object.hasOwn(raw, key))
  )
    invalid(`${label}字段不完整或包含未知字段`)
  return raw
}
function quantity(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_INVENTORY_QUANTITY
  )
    invalid(`数量须为 0–${MAX_INVENTORY_QUANTITY} 的整数`)
  return value
}
function revision(value: unknown, allowEmpty = false): string {
  if (
    typeof value !== 'string' ||
    (!(allowEmpty && value === '') && !/^[A-Za-z0-9_-]{1,80}$/.test(value))
  )
    invalid('库存版本错误')
  return value
}
function timestamp(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))
    invalid('记录时间错误')
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) invalid('记录时间错误')
  return value
}
function entries<T>(
  value: unknown,
  parse: (entry: unknown) => T & { identity: MaterialIdentity },
): T[] {
  if (!Array.isArray(value) || value.length > MAX_INVENTORY_ENTRIES)
    invalid(`库存最多包含 ${MAX_INVENTORY_ENTRIES} 项`)
  const keys = new Set<string>()
  return value
    .map((entry) => {
      const parsed = parse(entry)
      if (keys.has(parsed.identity.key)) invalid('库存包含重复物料')
      keys.add(parsed.identity.key)
      return parsed
    })
    .sort((a, b) => a.identity.key.localeCompare(b.identity.key))
}
function parseEntry(value: unknown): InventoryEntry {
  const raw = object(value, ['identity', 'quantity', 'revision', 'updatedAt'], '库存记录')
  return {
    identity: validateMaterialIdentity(raw.identity),
    quantity: quantity(raw.quantity),
    revision: revision(raw.revision),
    updatedAt: timestamp(raw.updatedAt),
  }
}
function snapshot(value: unknown): InventorySnapshot {
  const raw = object(value, ['version', 'revision', 'entries'], '库存存档')
  if (raw.version !== 1) invalid('暂不支持此库存版本')
  const parsed = {
    version: 1 as const,
    revision: revision(raw.revision, true),
    entries: entries(raw.entries, parseEntry),
  }
  if (parsed.revision === '' && parsed.entries.length) invalid('库存缺少存档版本')
  return parsed
}
function backup(value: unknown): InventoryBackup {
  const raw = object(value, ['format', 'version', 'exportedAt', 'entries'], '库存备份')
  if (raw.format !== 'pixel-beads-inventory' || raw.version !== 1) invalid('不是支持的库存备份格式')
  const parsed: InventoryBackup = {
    format: 'pixel-beads-inventory',
    version: 1,
    exportedAt: timestamp(raw.exportedAt),
    entries: entries(raw.entries, (entry) => {
      const record = object(entry, ['identity', 'quantity'], '备份库存记录')
      return {
        identity: validateMaterialIdentity(record.identity),
        quantity: quantity(record.quantity),
      }
    }),
  }
  checkSize(JSON.stringify(parsed))
  return parsed
}
function checkSize(json: string): void {
  if (
    json.length > MAX_INVENTORY_BYTES ||
    new TextEncoder().encode(json).byteLength > MAX_INVENTORY_BYTES
  )
    invalid('库存内容过大，最多支持 4 MB')
}
function parseJSON(json: string): unknown {
  checkSize(json)
  try {
    return JSON.parse(json)
  } catch {
    return invalid('无法读取 JSON')
  }
}
function newRevision(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  if (globalThis.crypto?.getRandomValues) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
    return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  throw new Error('当前浏览器无法生成安全的库存版本，库存仅可读取。')
}
function write(next: InventorySnapshot): InventorySnapshot {
  const validated = snapshot(next)
  const json = JSON.stringify(validated)
  checkSize(json)
  try {
    globalThis.localStorage.setItem(INVENTORY_KEY, json)
  } catch {
    throw new Error(
      '库存保存失败，可能是本地空间已满或浏览器禁止保存。原库存未改变，请导出备份后重试。',
    )
  }
  return validated
}
async function withWriteLock<T>(operation: () => T): Promise<T> {
  if (!globalThis.navigator?.locks?.request)
    throw new Error('当前浏览器不支持安全的多页面库存保存，库存处于只读模式；仍可查看和导出。')
  return globalThis.navigator.locks.request(LOCK_NAME, { mode: 'exclusive' }, operation)
}
function equal(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function loadInventory(): InventorySnapshot {
  let raw: string | null
  try {
    raw = globalThis.localStorage.getItem(INVENTORY_KEY)
  } catch {
    throw new Error('库存读取失败，浏览器可能禁止了本地存储。请允许此网站读取本地数据后重试。')
  }
  return raw === null ? { version: 1, revision: '', entries: [] } : snapshot(parseJSON(raw))
}

export async function setInventoryQuantity(
  identity: MaterialIdentity,
  value: number | null,
  expected: InventoryEntry | null,
): Promise<InventorySnapshot> {
  const checkedIdentity = validateMaterialIdentity(identity)
  const checkedQuantity = value === null ? null : quantity(value)
  const checkedExpected = expected === null ? null : parseEntry(expected)
  if (checkedExpected && checkedExpected.identity.key !== checkedIdentity.key)
    invalid('期望库存与待修改物料不匹配')
  return withWriteLock(() => {
    const current = loadInventory()
    const existing =
      current.entries.find((entry) => entry.identity.key === checkedIdentity.key) ?? null
    if (!equal(existing, checkedExpected)) throw new InventoryConflictError()
    if ((existing?.quantity ?? null) === checkedQuantity) return current
    const next = current.entries.filter((entry) => entry.identity.key !== checkedIdentity.key)
    if (checkedQuantity !== null)
      next.push({
        identity: checkedIdentity,
        quantity: checkedQuantity,
        revision: newRevision(),
        updatedAt: new Date().toISOString(),
      })
    return write({ version: 1, revision: newRevision(), entries: next })
  })
}

export function serializeInventoryBackup(input: InventorySnapshot): string {
  const checked = snapshot(input)
  const file = backup({
    format: 'pixel-beads-inventory',
    version: 1,
    exportedAt: new Date().toISOString(),
    entries: checked.entries.map(({ identity, quantity }) => ({ identity, quantity })),
  })
  const json = JSON.stringify(file)
  checkSize(json)
  return json
}
export function parseInventoryBackup(json: string): InventoryBackup {
  if (typeof json !== 'string') invalid('请导入 JSON 库存备份文件')
  return backup(parseJSON(json))
}
export function previewInventoryImport(
  incoming: InventoryBackup,
  current: InventorySnapshot,
): InventoryImportPreview {
  const file = backup(incoming)
  const saved = new Map(
    snapshot(current).entries.map((entry) => [entry.identity.key, entry.quantity]),
  )
  const result = { added: 0, identical: 0, conflicts: 0 }
  for (const entry of file.entries) {
    if (!saved.has(entry.identity.key)) result.added++
    else if (saved.get(entry.identity.key) === entry.quantity) result.identical++
    else result.conflicts++
  }
  return result
}
export async function importInventoryBackup(
  incoming: InventoryBackup,
  expected: InventorySnapshot,
  mode: InventoryImportMode = 'keep-existing',
): Promise<InventorySnapshot> {
  const file = backup(incoming)
  const checkedExpected = snapshot(expected)
  if (!['keep-existing', 'replace'].includes(mode)) invalid('导入合并方式错误')
  return withWriteLock(() => {
    const current = loadInventory()
    if (!equal(current, checkedExpected)) throw new InventoryConflictError()
    const merged = new Map(current.entries.map((entry) => [entry.identity.key, entry]))
    let changed = false
    const now = new Date().toISOString()
    for (const entry of file.entries) {
      const existing = merged.get(entry.identity.key)
      if (existing && (mode === 'keep-existing' || existing.quantity === entry.quantity)) continue
      merged.set(entry.identity.key, { ...entry, revision: newRevision(), updatedAt: now })
      changed = true
    }
    if (!changed) return current
    return write({ version: 1, revision: newRevision(), entries: [...merged.values()] })
  })
}
