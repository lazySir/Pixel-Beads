import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PALETTES } from '../data/palettes'
import { materialIdentity } from '../core/materials'
import type { Project } from '../types'
import {
  INVENTORY_KEY,
  MAX_INVENTORY_BYTES,
  InventoryConflictError,
  loadInventory,
  setInventoryQuantity,
  serializeInventoryBackup,
  parseInventoryBackup,
  previewInventoryImport,
  importInventoryBackup,
} from './inventory'

class MemoryStorage {
  data = new Map<string, string>()
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.data.set(key, value)
  }
}
function queuedLocks() {
  let tail: Promise<unknown> = Promise.resolve()
  return {
    request: vi.fn((_name: string, _options: unknown, operation: () => unknown) => {
      const result = tail.then(operation)
      tail = result.catch(() => {})
      return result
    }),
  }
}
const fixture: Project = {
  id: 'inventory-project',
  name: '库存测试',
  width: 8,
  height: 8,
  cells: Array(64).fill(null),
  palette: PALETTES[0].colors,
  paletteId: 'studio-48',
  completed: [],
  beadSize: 5,
  createdAt: '2026-12-03T00:00:00.000Z',
  updatedAt: '2026-12-03T00:00:00.000Z',
}
const first = materialIdentity(fixture, fixture.palette[0])
const second = materialIdentity(fixture, fixture.palette[1])
let storage: MemoryStorage
let locks: ReturnType<typeof queuedLocks>
beforeEach(() => {
  storage = new MemoryStorage()
  locks = queuedLocks()
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('navigator', { locks })
})
afterEach(() => vi.unstubAllGlobals())

describe('local inventory', () => {
  it('keeps unknown distinct from zero, returns isolated snapshots and deletes back to unknown', async () => {
    expect(loadInventory()).toEqual({ version: 1, revision: '', entries: [] })
    const saved = await setInventoryQuantity(first, 0, null)
    expect(saved.entries[0]).toMatchObject({ identity: first, quantity: 0 })
    expect(saved.revision).not.toBe('')
    expect(saved.entries[0].revision).not.toBe('')
    const snapshot = loadInventory()
    snapshot.entries[0].quantity = 100
    expect(loadInventory().entries[0].quantity).toBe(0)
    const cleared = await setInventoryQuantity(first, null, saved.entries[0])
    expect(cleared.entries).toEqual([])
    expect(cleared.revision).not.toBe(saved.revision)
  })

  it('is idempotent without unnecessary writes or revision changes', async () => {
    const writes = vi.spyOn(storage, 'setItem')
    const missing = await setInventoryQuantity(first, null, null)
    expect(missing.revision).toBe('')
    expect(writes).not.toHaveBeenCalled()
    const saved = await setInventoryQuantity(first, 10, null)
    expect(await setInventoryQuantity(first, 10, saved.entries[0])).toEqual(saved)
    expect(writes).toHaveBeenCalledTimes(1)
  })

  it('serializes concurrent different-item writes without dropping either result', async () => {
    await Promise.all([
      setInventoryQuantity(first, 10, null),
      setInventoryQuantity(second, 20, null),
    ])
    expect(
      loadInventory()
        .entries.map((entry) => entry.quantity)
        .sort((a, b) => a - b),
    ).toEqual([10, 20])
    expect(locks.request).toHaveBeenCalledTimes(2)
    expect(new Set(locks.request.mock.calls.map((call) => call[0])).size).toBe(1)
    expect(
      locks.request.mock.calls.every((call) => (call[1] as { mode: string }).mode === 'exclusive'),
    ).toBe(true)
  })

  it('rejects stale same-item edits but accepts a current edit after another item changes', async () => {
    const original = await setInventoryQuantity(first, 10, null)
    await setInventoryQuantity(second, 20, null)
    const updated = await setInventoryQuantity(first, 11, original.entries[0])
    expect(updated.entries).toHaveLength(2)
    const before = storage.getItem(INVENTORY_KEY)
    await expect(setInventoryQuantity(first, 12, original.entries[0])).rejects.toBeInstanceOf(
      InventoryConflictError,
    )
    await expect(setInventoryQuantity(first, null, original.entries[0])).rejects.toBeInstanceOf(
      InventoryConflictError,
    )
    expect(storage.getItem(INVENTORY_KEY)).toBe(before)
  })

  it('detects concurrent same-item creation and delete-recreate revisions', async () => {
    const outcomes = await Promise.allSettled([
      setInventoryQuantity(first, 1, null),
      setInventoryQuantity(first, 2, null),
    ])
    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1)
    expect(outcomes.filter((outcome) => outcome.status === 'rejected')).toHaveLength(1)
    const old = loadInventory().entries[0]
    await setInventoryQuantity(first, null, old)
    await setInventoryQuantity(first, old.quantity, null)
    await expect(setInventoryQuantity(first, 3, old)).rejects.toBeInstanceOf(InventoryConflictError)
  })

  it.each([-1, 1.5, NaN, Infinity, 1000000])(
    'rejects invalid quantity %s without writing',
    async (quantity) => {
      await expect(setInventoryQuantity(first, quantity, null)).rejects.toThrow()
      expect(storage.data.size).toBe(0)
    },
  )

  it('refuses damaged data and unsupported versions without replacing the original string', async () => {
    for (const raw of ['', '{broken', '{}', '{"version":2,"revision":"one","entries":[]}']) {
      storage.setItem(INVENTORY_KEY, raw)
      expect(() => loadInventory()).toThrow(/库存/)
      await expect(setInventoryQuantity(first, 1, null)).rejects.toThrow(/库存/)
      expect(storage.getItem(INVENTORY_KEY)).toBe(raw)
    }
  })

  it('keeps the original stored data on quota failure and reports denied reads', async () => {
    const saved = await setInventoryQuantity(first, 10, null)
    const before = storage.getItem(INVENTORY_KEY)
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    await expect(setInventoryQuantity(first, 20, saved.entries[0])).rejects.toThrow(/库存.*保存/)
    expect(storage.getItem(INVENTORY_KEY)).toBe(before)
    vi.spyOn(storage, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    expect(() => loadInventory()).toThrow(/库存.*读取/)
  })

  it('offers read and export without Web Locks but refuses every write', async () => {
    const saved = await setInventoryQuantity(first, 4, null)
    const backup = parseInventoryBackup(serializeInventoryBackup(saved))
    vi.stubGlobal('navigator', {})
    expect(loadInventory()).toEqual(saved)
    expect(parseInventoryBackup(serializeInventoryBackup(saved)).entries[0].quantity).toBe(4)
    await expect(setInventoryQuantity(first, 5, saved.entries[0])).rejects.toThrow(/只读/)
    await expect(importInventoryBackup(backup, saved)).rejects.toThrow(/只读/)
    expect(loadInventory()).toEqual(saved)
  })
})

describe('inventory backup', () => {
  it('round-trips zero and custom identity while omitting local entry revisions', async () => {
    await setInventoryQuantity(first, 0, null)
    const custom = materialIdentity({ ...fixture, paletteId: 'custom' }, fixture.palette[0])
    const saved = await setInventoryQuantity(custom, 8, null)
    const backup = parseInventoryBackup(serializeInventoryBackup(saved))
    expect(backup.format).toBe('pixel-beads-inventory')
    expect(backup.entries).toEqual(
      saved.entries.map(({ identity, quantity }) => ({ identity, quantity })),
    )
    expect(backup.entries.every((entry) => !Object.hasOwn(entry, 'revision'))).toBe(true)
    expect(
      parseInventoryBackup(serializeInventoryBackup({ version: 1, revision: '', entries: [] }))
        .entries,
    ).toEqual([])
  })

  it('previews added, identical and conflicting rows and defaults to keeping current quantities', async () => {
    const incomingState = await setInventoryQuantity(first, 1, null)
    const incomingBoth = await setInventoryQuantity(second, 2, null)
    const incoming = parseInventoryBackup(serializeInventoryBackup(incomingBoth))
    storage.data.clear()
    const current = await setInventoryQuantity(first, 9, null)
    expect(previewInventoryImport(incoming, current)).toEqual({
      added: 1,
      identical: 0,
      conflicts: 1,
    })
    const writes = vi.spyOn(storage, 'setItem')
    const merged = await importInventoryBackup(incoming, current)
    expect(merged.entries.find((entry) => entry.identity.key === first.key)?.quantity).toBe(9)
    expect(merged.entries.find((entry) => entry.identity.key === second.key)?.quantity).toBe(2)
    expect(writes).toHaveBeenCalledTimes(1)
    expect(previewInventoryImport(incoming, merged)).toEqual({
      added: 0,
      identical: 1,
      conflicts: 1,
    })
    expect(await importInventoryBackup(incoming, merged)).toEqual(merged)
    expect(writes).toHaveBeenCalledTimes(1)
    const replaced = await importInventoryBackup(incoming, merged, 'replace')
    expect(replaced.entries.find((entry) => entry.identity.key === first.key)?.quantity).toBe(1)
    expect(writes).toHaveBeenCalledTimes(2)
    expect(incomingState.entries[0].quantity).toBe(1)
  })

  it('rejects a stale whole snapshot after any item changed, without partial merge', async () => {
    const before = await setInventoryQuantity(first, 1, null)
    const incoming = parseInventoryBackup(serializeInventoryBackup(before))
    await setInventoryQuantity(second, 2, null)
    const raw = storage.getItem(INVENTORY_KEY)
    await expect(importInventoryBackup(incoming, before, 'replace')).rejects.toBeInstanceOf(
      InventoryConflictError,
    )
    expect(storage.getItem(INVENTORY_KEY)).toBe(raw)
  })

  it('validates the whole backup before import, rejecting duplicates, forged identity and malformed final entries', async () => {
    const saved = await setInventoryQuantity(first, 1, null)
    const good = parseInventoryBackup(serializeInventoryBackup(saved))
    const raw = storage.getItem(INVENTORY_KEY)
    const invalid = [
      { ...good, version: 2 },
      { ...good, extra: 1 },
      { ...good, exportedAt: '2026-02-30T00:00:00.000Z' },
      { ...good, entries: [...good.entries, good.entries[0]] },
      { ...good, entries: [...good.entries, { identity: second, quantity: -1 }] },
      { ...good, entries: [{ ...good.entries[0], identity: { ...first, key: 'forged' } }] },
      { ...good, entries: [{ ...good.entries[0], quantity: null }] },
      { ...good, entries: [{ ...good.entries[0], revision: 'unexpected' }] },
    ]
    for (const value of invalid) {
      expect(() => parseInventoryBackup(JSON.stringify(value))).toThrow()
      await expect(importInventoryBackup(value as typeof good, saved)).rejects.toThrow()
      expect(storage.getItem(INVENTORY_KEY)).toBe(raw)
    }
    expect(() => parseInventoryBackup(' '.repeat(MAX_INVENTORY_BYTES + 1))).toThrow(/过大/)
    expect(() => parseInventoryBackup('汉'.repeat(Math.ceil(MAX_INVENTORY_BYTES / 3) + 1))).toThrow(
      /过大/,
    )
  })

  it('refuses malformed snapshots and prototype keys instead of dropping inventory silently', async () => {
    const saved = await setInventoryQuantity(first, 1, null)
    for (const value of [
      { ...saved, entries: [...saved.entries, saved.entries[0]] },
      { ...saved, entries: [{ ...saved.entries[0], quantity: null }] },
      { ...saved, extra: true },
    ]) {
      storage.setItem(INVENTORY_KEY, JSON.stringify(value))
      expect(() => loadInventory()).toThrow()
    }
    const backup = serializeInventoryBackup(saved)
    expect(() => parseInventoryBackup(backup.replace('{', '{"__proto__":{},'))).toThrow()
    expect(({} as { polluted?: string }).polluted).toBeUndefined()
  })

  it('can back up a valid large local inventory without formatting pushing it over the file limit', () => {
    const longProject = {
      ...fixture,
      id: 'P'.repeat(80),
      name: 'n'.repeat(120),
      paletteId: 'custom',
    }
    const large = {
      version: 1 as const,
      revision: 'large-snapshot',
      entries: Array.from({ length: 6000 }, (_, index) => ({
        identity: materialIdentity(longProject, {
          id: String(index).padStart(40, 'C'),
          name: 'N'.repeat(80),
          hex: '#123456',
        }),
        quantity: 999999,
        revision: 'revision-'.padEnd(36, 'r'),
        updatedAt: '2026-12-03T00:00:00.000Z',
      })),
    }
    const raw = JSON.stringify(large)
    expect(new TextEncoder().encode(raw).byteLength).toBeLessThan(MAX_INVENTORY_BYTES)
    storage.setItem(INVENTORY_KEY, raw)
    const loaded = loadInventory()
    expect(parseInventoryBackup(serializeInventoryBackup(loaded)).entries).toHaveLength(6000)
  })

  it('does not partially merge an import when the final storage write fails', async () => {
    const incoming = parseInventoryBackup(
      serializeInventoryBackup(await setInventoryQuantity(first, 1, null)),
    )
    storage.data.clear()
    const current = await setInventoryQuantity(second, 2, null)
    const before = storage.getItem(INVENTORY_KEY)
    const writes = vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    await expect(importInventoryBackup(incoming, current)).rejects.toThrow(/库存.*保存/)
    expect(writes).toHaveBeenCalledTimes(1)
    expect(storage.getItem(INVENTORY_KEY)).toBe(before)
  })
})
