import { describe, expect, it } from 'vitest'
import type { Project } from '../types'
import { PALETTES } from '../data/palettes'
import { parseBackup, serializeBackup } from './backup'
import { serializeProject } from './storage'

function fixture(id = 'saved-one'): Project {
  return {
    id,
    name: '小花',
    paletteId: 'custom',
    width: 8,
    height: 8,
    palette: [{ id: 'red', name: '红', hex: '#CC3322' }],
    cells: ['red', ...Array<string | null>(63).fill(null)],
    completed: [0],
    beadSize: 2.6,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  }
}

function envelope(projects: Project[] = [fixture()]) {
  return {
    format: 'pixel-beads-library',
    version: 1,
    exportedAt: '2026-12-03T00:00:00.000Z',
    projects: projects.map((project) => JSON.parse(serializeProject(project))),
  }
}

describe('library backup', () => {
  it('exports portable project envelopes with attribution and preserves progress', () => {
    const color = PALETTES.find((palette) => palette.id === 'mard-221')!.colors[0]
    const branded = {
      ...fixture('branded'),
      paletteId: 'mard-221',
      palette: [color],
      cells: [color.id, ...Array<string | null>(63).fill(null)],
    }
    const serialized = serializeBackup([fixture(), branded])
    const file = JSON.parse(serialized)
    expect(file.format).toBe('pixel-beads-library')
    expect(file.projects[1].attribution).toMatchObject({ author: 'MakeBead', license: 'CC BY 4.0' })
    const result = parseBackup(serialized)
    expect(result.projects.map((project) => project.id)).toEqual(['saved-one', 'branded'])
    expect(result.projects[0]).toMatchObject({ name: '小花', beadSize: 2.6, completed: [0] })
    expect(new Date(result.exportedAt).toISOString()).toBe(result.exportedAt)
  })

  it('includes a new draft but omits one identical to its saved version', () => {
    expect(parseBackup(serializeBackup([fixture()], fixture())).projects).toHaveLength(1)
    const result = parseBackup(serializeBackup([fixture()], fixture('draft-only')))
    expect(result.projects.map((project) => project.id)).toEqual(['saved-one', 'draft-only'])
  })

  it('keeps a changed draft under a new identity without mutating either source', () => {
    const saved = fixture()
    const draft = {
      ...saved,
      name: '新草稿',
      cells: ['red', 'red', ...Array<string | null>(62).fill(null)],
    }
    const before = JSON.stringify({ saved, draft })
    const projects = parseBackup(serializeBackup([saved], draft)).projects
    expect(projects).toHaveLength(2)
    expect(projects[0]).toEqual(saved)
    expect(projects[1]).toMatchObject({ name: '新草稿 · 当前草稿', completed: [0], beadSize: 2.6 })
    expect(projects[1].id).not.toBe(saved.id)
    expect(projects[1].cells.slice(0, 3)).toEqual(['red', 'red', null])
    expect(JSON.stringify({ saved, draft })).toBe(before)
  })

  it('fits the draft suffix within the valid project name limit', () => {
    const draft = { ...fixture(), name: '长'.repeat(120) }
    const projects = parseBackup(serializeBackup([fixture()], draft)).projects
    expect(projects[1].name.length).toBeLessThanOrEqual(120)
    expect(projects[1].name).toMatch(/ · 当前草稿$/)
  })

  it.each([
    ['unknown container keys', { extra: true }],
    ['wrong format', { format: 'other' }],
    ['unknown version', { version: 2 }],
    ['invalid timestamp', { exportedAt: '2026-02-30T00:00:00.000Z' }],
    ['missing timestamp', { exportedAt: undefined }],
    ['empty project list', { projects: [] }],
    ['bare projects', { projects: [fixture()] }],
    [
      'duplicate project identities',
      { projects: [envelope().projects[0], envelope().projects[0]] },
    ],
  ])('rejects %s', (_label, patch) => {
    expect(() => parseBackup(JSON.stringify({ ...envelope(), ...patch }))).toThrow(
      /[\u4e00-\u9fff]/,
    )
  })

  it('rejects an invalid last project and forged attribution without returning a partial list', () => {
    const file = envelope([fixture(), fixture('second')])
    file.projects[1].project.completed = [63]
    expect(() => parseBackup(JSON.stringify(file))).toThrow()
    const color = PALETTES.find((palette) => palette.id === 'mard-221')!.colors[0]
    const branded = envelope([
      { ...fixture(), paletteId: 'mard-221', palette: [color], cells: Array(64).fill(color.id) },
    ])
    branded.projects[0].attribution.author = 'forged'
    expect(() => parseBackup(JSON.stringify(branded))).toThrow()
  })

  it('enforces the project count on export, parse, and inclusion of an extra draft', () => {
    const projects = Array.from({ length: 100 }, (_, index) => fixture(`project-${index}`))
    expect(parseBackup(serializeBackup(projects)).projects).toHaveLength(100)
    expect(() => serializeBackup([...projects, fixture('extra')])).toThrow(/100/)
    expect(() => serializeBackup(projects, fixture('extra-draft'))).toThrow(/100/)
    expect(() => parseBackup(JSON.stringify(envelope([...projects, fixture('extra')])))).toThrow(
      /100/,
    )
    expect(() => serializeBackup([])).toThrow()
  })

  it('rejects oversized UTF-8 files before parsing and bounds the serialized result', () => {
    expect(() => parseBackup(' '.repeat(20 * 1024 * 1024 + 1))).toThrow(/20/)
    expect(() => parseBackup('汉'.repeat(7 * 1024 * 1024))).toThrow(/20/)
    const colorId = 'A'.repeat(40)
    const large = {
      ...fixture(),
      width: 128,
      height: 128,
      palette: [{ id: colorId, name: '红', hex: '#CC3322' }],
      cells: Array<string>(128 * 128).fill(colorId),
    }
    const projects = Array.from({ length: 40 }, (_, index) => ({ ...large, id: `large-${index}` }))
    expect(() => serializeBackup(projects)).toThrow(/20/)
  })

  it('rejects malformed JSON and prototype fields without changing object prototypes', () => {
    expect(() => parseBackup('{')).toThrow(/JSON/)
    expect(() => parseBackup(JSON.stringify(envelope()).replace('{', '{"__proto__":{},'))).toThrow()
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})
