import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Project } from '../types'
import {
  createProject,
  copyProject,
  projectModifiedAt,
  safeDisplayName,
  deleteProject,
  listProjects,
  loadDraft,
  parseProject,
  saveDraft,
  saveProject,
  serializeProject,
} from './storage'
import { PALETTES } from '../data/palettes'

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

describe('local project storage', () => {
  beforeEach(() => vi.stubGlobal('localStorage', new MemoryStorage()))
  afterEach(() => vi.unstubAllGlobals())

  it('refuses to overwrite a draft changed by another tab using the previously read snapshot', () => {
    const original = fixture()
    saveDraft(original, null)
    const edited = { ...original, name: '另一页的新作品', updatedAt: '2026-12-03T00:01:00.000Z' }
    saveDraft(edited, original)
    expect(() => saveDraft(original, original)).toThrow(/另一标签页/)
    expect(loadDraft()).toEqual(edited)
    // A second tab saving exactly the same document is harmless.
    expect(() => saveDraft(edited, original)).not.toThrow()
  })

  it('protects a newer gallery version when an older tab leaves its project', () => {
    const newer = { ...fixture(), name: '新稿', updatedAt: '2026-12-03T00:01:00.000Z' }
    saveProject(newer)
    expect(() => saveProject(fixture())).toThrow(/较新版本/)
    expect(listProjects()[0]).toEqual(newer)
  })

  it('allows explicit undo of the last saved gallery version and detects equal-time conflicting edits', () => {
    const original = fixture()
    const saved = { ...original, name: '已保存的修改' }
    saveProject(original, null)
    saveProject(saved, original)
    saveProject(original, saved)
    expect(listProjects()[0]).toEqual(original)
    expect(() => saveProject({ ...original, name: '过时分支' }, saved)).toThrow(/另一标签页/)
    expect(listProjects()[0]).toEqual(original)
  })

  it('saves and restores drafts with their completion state', () => {
    expect(loadDraft()).toBeNull()
    saveDraft(fixture())
    expect(loadDraft()).toEqual(fixture())
  })

  it('upserts, sorts and deletes gallery projects without duplicating ids', () => {
    saveProject(fixture())
    saveProject({ ...fixture(), id: 'newer', updatedAt: '2026-12-03T01:00:00.000Z' })
    saveProject({ ...fixture(), name: '重命名' })
    expect(listProjects().map((project) => project.id)).toEqual(['newer', 'test-project'])
    expect(listProjects()[1].name).toBe('重命名')
    deleteProject('newer')
    expect(listProjects().map((project) => project.id)).toEqual(['test-project'])
  })

  it('recovers from corrupted draft and gallery content', () => {
    saveDraft(fixture())
    saveProject(fixture())
    for (const key of [...(localStorage as MemoryStorage).data.keys()])
      localStorage.setItem(key, '{broken')
    expect(loadDraft()).toBeNull()
    expect(listProjects()).toEqual([])
  })

  it('reports unavailable storage and quota failures in Chinese', () => {
    vi.stubGlobal('localStorage', {
      getItem() {
        throw new Error('SecurityError')
      },
      setItem() {
        throw new Error('QuotaExceededError')
      },
    })
    expect(() => loadDraft()).toThrow(/[\u4e00-\u9fff]/)
    expect(() => saveDraft(fixture())).toThrow(/[\u4e00-\u9fff]/)
  })
})
