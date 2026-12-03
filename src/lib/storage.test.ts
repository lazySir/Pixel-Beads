import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Project } from '../types'
import {
  createProject,
  copyProject,
  projectModifiedAt,
  safeDisplayName,
  deleteProject,
  listDeletedProjects,
  restoreDeletedProject,
  purgeDeletedProject,
  CorruptDraftError,
  LibraryConflictError,
  replaceCorruptDraft,
  MAX_DELETED_PROJECTS,
  readLegacyLibrarySource,
  listProjects,
  loadDraft,
  parseProject,
  saveDraft,
  saveProject,
  serializeProject,
  importBackupProjects,
  readLibraryBackupSources,
} from './storage'
import { PALETTES } from '../data/palettes'
import { parseBackup, serializeBackup } from './backup'

function fixture(): Project {
  return {
    id: 'test-project',
    name: '小狐狸',
    paletteId: 'studio',
    width: 8,
    height: 8,
    cells: ['A01', 'A02', ...Array<string | null>(62).fill(null)],
    palette: [
      { id: 'A01', name: '橘红', hex: '#EE7733' },
      { id: 'A02', name: '奶白', hex: '#FFF3DD' },
    ],
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
    completed: [0],
    beadSize: 5,
  }
}

class MemoryStorage implements Storage {
  data = new Map<string, string>()
  get length() {
    return this.data.size
  }
  clear() {
    this.data.clear()
  }
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
  setItem(key: string, value: string) {
    this.data.set(key, value)
  }
}

describe('project serialization', () => {
  it('normalizes generated names without accepting invalid imported names', () => {
    expect(safeDisplayName('  A\tB\nC\u0000D  ')).toBe('A B C D')
    expect(safeDisplayName('\t\n', '图片作品')).toBe('图片作品')
    expect(safeDisplayName('a'.repeat(121))).toHaveLength(120)
    expect(createProject(fixture(), 'A\tB').name).toBe('A B')
    expect(() => parseProject(JSON.stringify({ ...fixture(), name: 'A\tB' }))).toThrow()
  })

  it('copies imported projects with new timestamps while preserving work and progress', () => {
    const source = {
      ...fixture(),
      createdAt: '2099-01-01T00:00:00.000Z',
      updatedAt: '2099-01-01T00:00:00.000Z',
      beadSize: 2.6,
    }
    const copy = copyProject(source)
    expect(copy.id).not.toBe(source.id)
    expect(copy.createdAt).toBe(copy.updatedAt)
    expect(copy.createdAt).not.toBe(source.createdAt)
    expect(copy.completed).toEqual([0])
    expect(copy.beadSize).toBe(2.6)
    expect(parseProject(serializeProject(copy))).toEqual(copy)
    copy.completed.push(1)
    expect(source.completed).toEqual([0])
  })

  it('keeps a project saveable when the local clock moves backwards', () => {
    const source = {
      ...fixture(),
      createdAt: '2099-01-01T00:00:00.000Z',
      updatedAt: '2099-01-02T00:00:00.000Z',
    }
    expect(projectModifiedAt(source)).toBe(source.updatedAt)
    expect(() =>
      serializeProject({ ...source, updatedAt: projectModifiedAt(source) }),
    ).not.toThrow()
  })

  it('retains MARD attribution in portable JSON without changing the project schema', () => {
    const color = PALETTES.find((palette) => palette.id === 'mard-221')!.colors[0]
    const project = {
      ...fixture(),
      paletteId: 'mard-221',
      palette: [color],
      cells: Array(64).fill(color.id),
    }
    const json = serializeProject(project)
    const envelope = JSON.parse(json)
    expect(envelope.attribution.author).toBe('MakeBead')
    expect(envelope.attribution.license).toBe('CC BY 4.0')
    expect(envelope.attribution.sourceUrl).toContain(
      'https://github.com/makebead/craft-color-codes/',
    )
    expect(envelope.attribution.changes).toContain('未改动')
    expect(parseProject(json)).toEqual(project)
    envelope.attribution.sourceUrl = 'javascript:alert(1)'
    expect(() => parseProject(JSON.stringify(envelope))).toThrow(/[\u4e00-\u9fff]/)
  })

  it('round trips the whole project including transparent cells and progress', () => {
    const project = fixture()
    expect(parseProject(serializeProject(project))).toEqual(project)
  })

  it('also accepts an unwrapped project and returns independently owned arrays', () => {
    const project = fixture()
    const parsed = parseProject(JSON.stringify(project))
    parsed.cells[0] = null
    expect(project.cells[0]).toBe('A01')
    expect(parsed.name).toBe('小狐狸')
  })

  it.each([
    ['a huge grid', { width: 129 }],
    ['fractional dimensions', { width: 8.5 }],
    ['wrong cell count', { cells: ['A01'] }],
    ['unknown colors', { cells: ['missing', ...Array(63).fill(null)] }],
    ['a CSS injection', { palette: [{ id: 'A01', name: 'x', hex: 'red\" onload=\"alert(1)' }] }],
    [
      'duplicate palette ids',
      {
        palette: [
          { id: 'A01', name: 'x', hex: '#FFFFFF' },
          { id: 'A01', name: 'y', hex: '#000000' },
        ],
      },
    ],
    ['unsafe color ids', { palette: [{ id: '</text>', name: 'x', hex: '#FFFFFF' }] }],
    ['empty names', { name: '  ' }],
    ['long names', { name: 'a'.repeat(121) }],
    ['invalid timestamps', { updatedAt: 'yesterday' }],
    ['reversed timestamps', { updatedAt: '2020-01-01T00:00:00.000Z' }],
    ['invalid bead size', { beadSize: 0 }],
    ['a completed empty cell', { completed: [2] }],
    ['out of bounds completion', { completed: [64] }],
    ['duplicate completion', { completed: [0, 0] }],
    ['an unknown key', { unexpected: true }],
  ])('rejects %s with a readable error', (_label, patch) => {
    expect(() => parseProject(JSON.stringify({ ...fixture(), ...patch }))).toThrow(
      /[\u4e00-\u9fff]/,
    )
  })

  it('rejects invalid JSON, oversized data, wrong format versions and prototype keys', () => {
    expect(() => parseProject('{')).toThrow(/JSON/)
    expect(() => parseProject(' '.repeat(2 * 1024 * 1024 + 1))).toThrow(/大/)
    expect(() =>
      parseProject(JSON.stringify({ format: 'pixel-beads', version: 999, project: fixture() })),
    ).toThrow(/版本/)
    expect(() => parseProject(JSON.stringify(fixture()).replace('{', '{"__proto__":{},'))).toThrow(
      /[\u4e00-\u9fff]/,
    )
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('creates an independent project with fresh identity and defaults', () => {
    const source = fixture()
    const created = createProject(source, '  我的作品  ')
    expect(created.name).toBe('我的作品')
    expect(created.id).not.toBe(source.id)
    expect(created.completed).toEqual([])
    expect(created.beadSize).toBe(5)
    created.palette[0].name = 'changed'
    created.cells[0] = null
    expect(source.palette[0].name).toBe('橘红')
    expect(source.cells[0]).toBe('A01')
  })
})

const GALLERY = 'pixel-beads:library:v2'
const LEGACY = 'pixel-beads:projects:v1'
const DRAFT = 'pixel-beads:draft:v1'

function installLocks() {
  let tail: Promise<unknown> = Promise.resolve()
  const request = vi.fn((_name: string, _options: unknown, callback: () => unknown) => {
    const next = tail.then(callback)
    tail = next.catch(() => undefined)
    return next
  })
  vi.stubGlobal('navigator', { locks: { request } })
  return request
}

describe('local project storage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemoryStorage())
    installLocks()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('refuses to overwrite a draft changed by another tab', () => {
    const original = fixture()
    saveDraft(original, null)
    const edited = { ...original, name: '另一页的新作品' }
    saveDraft(edited, original)
    expect(() => saveDraft(original, original)).toThrow(/另一标签页/)
    expect(loadDraft()).toEqual(edited)
    expect(() => saveDraft(edited, original)).not.toThrow()
  })

  it('saves and restores drafts with their completion state', () => {
    expect(loadDraft()).toBeNull()
    saveDraft(fixture())
    expect(loadDraft()).toEqual(fixture())
  })

  it.each(['', '{broken', JSON.stringify({ ...fixture(), completed: [63] })])(
    'preserves corrupt draft raw data through all ordinary saves: %s',
    (raw) => {
      localStorage.setItem(DRAFT, raw)
      expect(() => loadDraft()).toThrow(CorruptDraftError)
      try {
        loadDraft()
      } catch (error) {
        expect((error as CorruptDraftError).raw).toBe(raw)
      }
      expect(() => saveDraft(fixture())).toThrow(CorruptDraftError)
      expect(() => saveDraft(fixture(), null)).toThrow(CorruptDraftError)
      expect(() => readLibraryBackupSources()).toThrow(/浏览器存稿已损坏/)
      expect(localStorage.getItem(DRAFT)).toBe(raw)
      replaceCorruptDraft(fixture(), raw)
      expect(loadDraft()).toEqual(fixture())
    },
  )

  it('only explicitly replaces the same corrupt raw draft, never a changed or valid draft', () => {
    localStorage.setItem(DRAFT, '{changed')
    expect(() => replaceCorruptDraft(fixture(), '{old')).toThrow(/另一标签页/)
    expect(localStorage.getItem(DRAFT)).toBe('{changed')
    localStorage.setItem(DRAFT, serializeProject(fixture()))
    expect(() =>
      replaceCorruptDraft({ ...fixture(), name: '替换' }, serializeProject(fixture())),
    ).toThrow()
    expect(loadDraft()).toEqual(fixture())
  })

  it('protects newer versions while allowing explicit undo using the saved snapshot', async () => {
    const original = fixture()
    const newer = { ...original, name: '新稿', updatedAt: '2026-12-03T00:01:00.000Z' }
    await saveProject(original, null)
    await saveProject(newer, original)
    await expect(saveProject(original)).rejects.toThrow(/较新版本/)
    await saveProject(original, newer)
    await expect(saveProject({ ...original, name: '过时分支' }, newer)).rejects.toThrow(
      LibraryConflictError,
    )
    expect(listProjects()).toEqual([original])
  })

  it('migrates a legacy array on one write without changing existing projects or draft', async () => {
    const original = fixture()
    const legacy = JSON.stringify([original])
    localStorage.setItem(LEGACY, legacy)
    saveDraft(original)
    const draft = localStorage.getItem(DRAFT)
    const writes = vi.spyOn(localStorage, 'setItem')
    await saveProject({ ...original, id: 'newer', updatedAt: '2026-12-03T01:00:00.000Z' })
    expect(writes).toHaveBeenCalledTimes(1)
    expect(JSON.parse(localStorage.getItem(GALLERY)!)).toMatchObject({
      format: 'pixel-beads-library',
      version: 1,
      trash: [],
    })
    expect(listProjects().map((p) => p.id)).toEqual(['newer', original.id])
    expect(listProjects()[1]).toEqual(original)
    expect(localStorage.getItem(DRAFT)).toBe(draft)
    expect(localStorage.getItem(LEGACY)).toBe(legacy)
  })

  it('isolates new library and trash from an older page that keeps saving the legacy key', async () => {
    localStorage.setItem(LEGACY, JSON.stringify([fixture()]))
    expect(listProjects()).toEqual([fixture()])
    expect(localStorage.getItem(GALLERY)).toBeNull()
    const deleted = await deleteProject(fixture().id, fixture())
    const migrated = localStorage.getItem(GALLERY)
    const older = { ...fixture(), name: '旧版页面稍后保存' }
    localStorage.setItem(LEGACY, JSON.stringify([older]))
    expect(listProjects()).toEqual([])
    expect(listDeletedProjects()).toEqual([deleted])
    expect(localStorage.getItem(GALLERY)).toBe(migrated)
    expect(readLibraryBackupSources().projects.map((project) => project.name)).toEqual([
      '小狐狸 · 回收作品',
    ])
    expect(readLegacyLibrarySource()).toMatchObject({
      hasLegacy: true,
      count: 1,
      projects: [older],
      error: null,
    })
    await purgeDeletedProject(deleted.deletionId, deleted)
    expect(readLibraryBackupSources().projects).toEqual([])
    expect(localStorage.getItem(LEGACY)).toBe(JSON.stringify([older]))
  })

  it('offers damaged legacy raw data separately without blocking the migrated library', async () => {
    expect(readLegacyLibrarySource().hasLegacy).toBe(false)
    localStorage.setItem(LEGACY, JSON.stringify([fixture()]))
    expect(readLegacyLibrarySource().hasLegacy).toBe(false)
    await saveProject(fixture())
    const raw = '{damaged-legacy'
    localStorage.setItem(LEGACY, raw)
    expect(readLegacyLibrarySource()).toMatchObject({
      hasLegacy: true,
      raw,
      count: null,
      projects: null,
    })
    expect(readLegacyLibrarySource().error).toMatch(/损坏/)
    await saveProject({ ...fixture(), name: '新版仍可保存' })
    expect(listProjects()[0].name).toBe('新版仍可保存')
    expect(readLibraryBackupSources().projects).toHaveLength(1)
    expect(localStorage.getItem(LEGACY)).toBe(raw)
  })

  it('preserves every legacy byte when first migration fails due to storage quota', async () => {
    const legacy = JSON.stringify([fixture()])
    localStorage.setItem(LEGACY, legacy)
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    await expect(deleteProject(fixture().id, fixture())).rejects.toThrow(/本地保存失败/)
    expect(localStorage.getItem(GALLERY)).toBeNull()
    expect(localStorage.getItem(LEGACY)).toBe(legacy)
    expect(listProjects()).toEqual([fixture()])
  })

  it.each([
    '',
    '{broken',
    '{}',
    JSON.stringify([fixture(), { ...fixture(), id: 'invalid', completed: [63] }]),
    JSON.stringify([fixture(), { ...fixture(), name: '同编号另一幅作品' }]),
    JSON.stringify({
      format: 'pixel-beads-library',
      version: 1,
      projects: [fixture()],
      trash: [{}],
    }),
  ])('refuses every gallery write and full backup when any record is damaged: %s', async (raw) => {
    localStorage.setItem(GALLERY, raw)
    await expect(saveProject(fixture())).rejects.toThrow(/现有作品库包含损坏或重复的记录/)
    await expect(deleteProject(fixture().id, fixture())).rejects.toThrow()
    await expect(importBackupProjects([fixture()])).rejects.toThrow()
    await expect(
      restoreDeletedProject('missing', {
        deletionId: 'missing',
        deletedAt: fixture().createdAt,
        project: fixture(),
      }),
    ).rejects.toThrow()
    expect(() => readLibraryBackupSources()).toThrow()
    expect(localStorage.getItem(GALLERY)).toBe(raw)
  })

  it('continues to expose readable projects without silently fixing the stored library', () => {
    const raw = JSON.stringify([fixture(), { ...fixture(), id: 'bad', completed: [63] }, fixture()])
    localStorage.setItem(GALLERY, raw)
    expect(listProjects()).toEqual([fixture()])
    expect(localStorage.getItem(GALLERY)).toBe(raw)
  })

  it('serializes independent writes under the same exclusive lock', async () => {
    const locks = installLocks()
    await Promise.all([
      saveProject(fixture(), null),
      saveProject({ ...fixture(), id: 'second' }, null),
      saveProject({ ...fixture(), id: 'third' }, null),
    ])
    expect(listProjects()).toHaveLength(3)
    expect(locks).toHaveBeenCalledTimes(3)
    expect(
      locks.mock.calls.every(
        ([name, options]) =>
          name === 'pixel-beads:library-write' &&
          (options as { mode: string }).mode === 'exclusive',
      ),
    ).toBe(true)
  })

  it('allows only one of two concurrent writes against the same snapshot', async () => {
    await saveProject(fixture(), null)
    const results = await Promise.allSettled([
      saveProject({ ...fixture(), name: '甲页' }, fixture()),
      saveProject({ ...fixture(), name: '乙页' }, fixture()),
    ])
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected'])
    expect(listProjects()[0].name).toBe('甲页')
  })

  it('keeps reads available and rejects changes clearly when browser locks are unavailable', async () => {
    localStorage.setItem(GALLERY, JSON.stringify([fixture()]))
    vi.stubGlobal('navigator', {})
    expect(listProjects()).toEqual([fixture()])
    expect(readLibraryBackupSources().projects).toEqual([fixture()])
    await expect(saveProject(fixture())).rejects.toThrow(/安全保存/)
    await expect(deleteProject(fixture().id, fixture())).rejects.toThrow(/安全保存/)
    expect(JSON.parse(localStorage.getItem(GALLERY)!)).toEqual([fixture()])
  })

  it('deletes to recoverable storage in one write and restores the full project', async () => {
    await saveProject(fixture())
    saveDraft(fixture())
    const draft = localStorage.getItem(DRAFT)
    const writes = vi.spyOn(localStorage, 'setItem')
    const deleted = await deleteProject(fixture().id, fixture())
    expect(writes).toHaveBeenCalledTimes(1)
    expect(listProjects()).toEqual([])
    expect(listDeletedProjects()).toEqual([deleted])
    expect(deleted.project).toEqual(fixture())
    expect(localStorage.getItem(DRAFT)).toBe(draft)
    writes.mockClear()
    const restored = await restoreDeletedProject(deleted.deletionId, deleted)
    expect(writes).toHaveBeenCalledTimes(1)
    expect(restored).toEqual(fixture())
    expect(listProjects()).toEqual([fixture()])
    expect(listDeletedProjects()).toEqual([])
  })

  it('rejects stale deletion when another tab has changed or removed the item', async () => {
    const latest = { ...fixture(), name: '另一页新版本' }
    await saveProject(latest)
    await expect(deleteProject(fixture().id, fixture())).rejects.toThrow(LibraryConflictError)
    expect(listProjects()).toEqual([latest])
    expect(listDeletedProjects()).toEqual([])
    await deleteProject(latest.id, latest)
    await expect(deleteProject(latest.id, latest)).rejects.toThrow(LibraryConflictError)
    expect(listDeletedProjects()).toHaveLength(1)
  })

  it('restores as a new independent copy when the original id is occupied', async () => {
    await saveProject(fixture())
    const deleted = await deleteProject(fixture().id, fixture())
    const newer = { ...fixture(), name: '新的同编号作品' }
    await saveProject(newer, null)
    const restored = await restoreDeletedProject(deleted.deletionId, deleted)
    expect(restored.id).not.toBe(fixture().id)
    expect(restored.name).toContain('恢复副本')
    expect(restored.cells).toEqual(fixture().cells)
    expect(restored.completed).toEqual(fixture().completed)
    expect(listProjects().find((p) => p.id === newer.id)).toEqual(newer)
    expect(listDeletedProjects()).toEqual([])
  })

  it('does not expire old recycled entries and refuses overflow instead of evicting them', async () => {
    for (let i = 0; i < MAX_DELETED_PROJECTS; i++) {
      const project = { ...fixture(), id: `item-${i}` }
      await saveProject(project)
      await deleteProject(project.id, project)
    }
    const container = JSON.parse(localStorage.getItem(GALLERY)!)
    container.trash.forEach((entry: { deletedAt: string }) => {
      entry.deletedAt = '2000-01-01T00:00:00.000Z'
    })
    localStorage.setItem(GALLERY, JSON.stringify(container))
    await saveProject(fixture())
    const before = localStorage.getItem(GALLERY)
    await expect(deleteProject(fixture().id, fixture())).rejects.toThrow(/20/)
    expect(localStorage.getItem(GALLERY)).toBe(before)
    expect(listProjects()).toEqual([fixture()])
    expect(listDeletedProjects()).toHaveLength(MAX_DELETED_PROJECTS)
  })

  it('purges only the expected recycled version and rejects stale restore or purge', async () => {
    await saveProject(fixture())
    const deleted = await deleteProject(fixture().id, fixture())
    const stale = { ...deleted, project: { ...deleted.project, name: '旧快照' } }
    await expect(purgeDeletedProject(deleted.deletionId, stale)).rejects.toThrow(
      LibraryConflictError,
    )
    await expect(restoreDeletedProject(deleted.deletionId, stale)).rejects.toThrow(
      LibraryConflictError,
    )
    await purgeDeletedProject(deleted.deletionId, deleted)
    expect(listDeletedProjects()).toEqual([])
    await expect(restoreDeletedProject(deleted.deletionId, deleted)).rejects.toThrow(
      LibraryConflictError,
    )
  })

  it('includes independent recycled copies in complete backup without changing stored state', async () => {
    expect(readLibraryBackupSources()).toEqual({ projects: [], draft: null })
    await saveProject(fixture())
    await deleteProject(fixture().id, fixture())
    await saveProject({ ...fixture(), name: '新的同编号作品' })
    saveDraft(fixture())
    const before = [...(localStorage as MemoryStorage).data.entries()]
    const sources = readLibraryBackupSources()
    expect(sources.projects).toHaveLength(2)
    expect(new Set(sources.projects.map((p) => p.id)).size).toBe(2)
    expect(sources.projects.find((p) => p.id !== fixture().id)).toMatchObject({
      name: '小狐狸 · 回收作品',
      cells: fixture().cells,
      completed: [0],
    })
    expect(sources.draft).toEqual(fixture())
    sources.projects[0].cells[0] = null
    expect([...(localStorage as MemoryStorage).data.entries()]).toEqual(before)
  })

  it('round trips active and recycled versions through the portable backup format', async () => {
    const original = { ...fixture(), name: '长'.repeat(120), beadSize: 2.6 }
    await saveProject(original)
    await deleteProject(original.id, original)
    await saveProject({
      ...original,
      name: '同编号新作品',
      cells: ['A02', 'A02', ...Array(62).fill(null)],
    })
    const sources = readLibraryBackupSources()
    const parsed = parseBackup(serializeBackup(sources.projects, sources.draft))
    expect(parsed.projects).toHaveLength(2)
    const recycled = parsed.projects.find((project) => project.name.endsWith(' · 回收作品'))!
    expect(recycled.name).toHaveLength(120)
    expect(recycled).toMatchObject({ cells: original.cells, beadSize: 2.6, completed: [0] })
    const imported = await importBackupProjects(parsed.projects)
    expect(new Set(imported.map((project) => project.id)).size).toBe(2)
    expect(
      imported.every((project) => !parsed.projects.some((source) => source.id === project.id)),
    ).toBe(true)
    expect(listDeletedProjects()).toHaveLength(1)
  })

  it('refuses ambiguous duplicate recovery records without silently dropping either one', async () => {
    await saveProject(fixture())
    const deleted = await deleteProject(fixture().id, fixture())
    const container = JSON.parse(localStorage.getItem(GALLERY)!)
    container.trash.push({ ...deleted, project: { ...deleted.project, name: '另一份回收稿' } })
    const raw = JSON.stringify(container)
    localStorage.setItem(GALLERY, raw)
    expect(() => listDeletedProjects()).toThrow(/损坏或重复/)
    await expect(saveProject(fixture())).rejects.toThrow(/损坏或重复/)
    await expect(purgeDeletedProject(deleted.deletionId, deleted)).rejects.toThrow(/损坏或重复/)
    expect(localStorage.getItem(GALLERY)).toBe(raw)
  })

  it('imports a complete batch as fresh copies in one write, preserving draft and trash', async () => {
    await saveProject(fixture())
    const deleted = await deleteProject(fixture().id, fixture())
    saveDraft(fixture())
    const draft = localStorage.getItem(DRAFT)
    const writes = vi.spyOn(localStorage, 'setItem')
    const added = await importBackupProjects([fixture(), { ...fixture(), id: 'second' }])
    expect(writes).toHaveBeenCalledTimes(1)
    expect(added).toHaveLength(2)
    expect(added.every((p) => p.id !== fixture().id && p.id !== 'second')).toBe(true)
    expect(listProjects()).toHaveLength(2)
    expect(listDeletedProjects()).toEqual([deleted])
    expect(localStorage.getItem(DRAFT)).toBe(draft)
    added[0].cells[0] = null
    expect(listProjects()[0].cells[0]).toBe('A01')
  })

  it('reads latest library when importing old snapshots without overwriting originals', async () => {
    await saveProject(fixture())
    const previous = listProjects()
    const newer = { ...fixture(), name: '另一页更新', updatedAt: '2026-12-03T00:01:00.000Z' }
    await saveProject(newer)
    await saveProject({ ...fixture(), id: 'new-project' })
    await importBackupProjects(previous)
    expect(listProjects()).toHaveLength(3)
    expect(listProjects().find((p) => p.id === newer.id)).toEqual(newer)
  })

  it('rejects empty, oversized, duplicate and partially invalid import batches with no writes', async () => {
    await saveProject(fixture())
    const before = localStorage.getItem(GALLERY)
    await expect(importBackupProjects([])).rejects.toThrow()
    await expect(
      importBackupProjects(
        Array.from({ length: 101 }, (_, i) => ({ ...fixture(), id: `item-${i}` })),
      ),
    ).rejects.toThrow(/100/)
    await expect(importBackupProjects([fixture(), fixture()])).rejects.toThrow()
    await expect(
      importBackupProjects([fixture(), { ...fixture(), id: 'bad', completed: [63] }]),
    ).rejects.toThrow()
    expect(localStorage.getItem(GALLERY)).toBe(before)
  })

  it('accepts a compact 20 MB batch even when indented JSON is larger', async () => {
    const id = 'A'.repeat(40)
    const project = {
      ...fixture(),
      width: 128,
      height: 128,
      palette: [{ id, name: '红', hex: '#CC3322' }],
      cells: Array<string>(128 * 128).fill(id),
    }
    expect(
      await importBackupProjects(
        Array.from({ length: 27 }, (_, i) => ({ ...project, id: `large-${i}` })),
      ),
    ).toHaveLength(27)
    expect(listProjects()).toHaveLength(27)
  })

  it.each(['save', 'delete', 'restore', 'purge', 'import'])(
    'leaves every byte intact on quota failure during %s',
    async (action) => {
      await saveProject(fixture())
      const deleted = await deleteProject(fixture().id, fixture())
      await saveProject(fixture())
      const before = localStorage.getItem(GALLERY)
      vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError')
      })
      const operation =
        action === 'save'
          ? saveProject({ ...fixture(), name: '新稿' })
          : action === 'delete'
            ? deleteProject(fixture().id, fixture())
            : action === 'restore'
              ? restoreDeletedProject(deleted.deletionId, deleted)
              : action === 'purge'
                ? purgeDeletedProject(deleted.deletionId, deleted)
                : importBackupProjects([fixture()])
      await expect(operation).rejects.toThrow(/本地保存失败/)
      expect(localStorage.getItem(GALLERY)).toBe(before)
    },
  )

  it('aborts if an uncooperative writer changes the library before final write', async () => {
    await saveProject(fixture())
    const storage = localStorage as MemoryStorage
    const latest = JSON.stringify([{ ...fixture(), name: '准备期间的新稿' }])
    const read = storage.getItem.bind(storage)
    let reads = 0
    vi.spyOn(storage, 'getItem').mockImplementation((key) => {
      if (key === GALLERY && ++reads === 2) storage.data.set(key, latest)
      return read(key)
    })
    await expect(importBackupProjects([fixture()])).rejects.toThrow(LibraryConflictError)
    expect(storage.data.get(GALLERY)).toBe(latest)
  })

  it('reports unavailable browser storage in Chinese', () => {
    vi.stubGlobal('localStorage', {
      getItem() {
        throw new Error('SecurityError')
      },
    })
    expect(() => loadDraft()).toThrow(/[\u4e00-\u9fff]/)
    expect(() => saveDraft(fixture())).toThrow(/[\u4e00-\u9fff]/)
  })
})
