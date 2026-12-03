import { describe, expect, it } from 'vitest'
import type { Pattern } from '../types'
import { copySelection, deleteSelection, normalizeSelection, pasteSelection } from './selection'

const red = { id: 'R', name: '红色', hex: '#FF0000' }
const blue = { id: 'B', name: '蓝色', hex: '#0000FF' }
const fixture = (width: number, cells: Pattern['cells'], palette = [red, blue]): Pattern => ({
  width,
  height: cells.length / width,
  cells,
  palette,
})

describe('rectangular selection', () => {
  it('normalizes inclusive reversed corners and intersects the board', () => {
    expect(normalizeSelection(8, 6, 5, 4, 2, 1)).toEqual({ x: 2, y: 1, width: 4, height: 4 })
    expect(normalizeSelection(8, 6, -3, -2, 2, 1)).toEqual({ x: 0, y: 0, width: 3, height: 2 })
    expect(normalizeSelection(8, 6, 7, 5, 7, 5)).toEqual({ x: 7, y: 5, width: 1, height: 1 })
    expect(normalizeSelection(8, 6, -3, 0, -1, 2)).toBeNull()
    expect(normalizeSelection(8, 6, 0.5, 0, 2, 2)).toBeNull()
    expect(normalizeSelection(8, 6, 0, 0, Infinity, 2)).toBeNull()
  })

  it('copies only selected cells and used colors into an independent clipboard', () => {
    const source = fixture(3, ['R', 'B', null, 'B', null, 'R'])
    const clipboard = copySelection(source, { x: 1, y: 0, width: 2, height: 2 }, 'custom')!
    expect(clipboard).toEqual({
      width: 2,
      height: 2,
      cells: ['B', null, null, 'R'],
      palette: [red, blue],
      sourcePaletteId: 'custom',
    })
    clipboard.cells[0] = null
    clipboard.palette[0].name = 'changed'
    expect(source.cells[1]).toBe('B')
    expect(source.palette[0].name).toBe('红色')
    expect(copySelection(source, { x: 5, y: 0, width: 2, height: 2 })).toBeNull()
  })

  it('copies and deletes the in-bounds intersection without mutating the original', () => {
    const source = fixture(2, ['R', 'B', null, 'R'])
    expect(copySelection(source, { x: -1, y: 0, width: 2, height: 1 })?.cells).toEqual(['R'])
    const next = deleteSelection(source, { x: 1, y: -1, width: 5, height: 3 })
    expect(next.cells).toEqual(['R', null, null, null])
    expect(next.palette).toBe(source.palette)
    expect(source.cells).toEqual(['R', 'B', null, 'R'])
    expect(deleteSelection(source, { x: 0, y: 1, width: 1, height: 1 })).toBe(source)
    expect(deleteSelection(source, { x: 10, y: 10, width: 2, height: 2 })).toBe(source)
  })
})

describe('selection paste', () => {
  it('overlays transparent cells by default and supports replacing the whole rectangle', () => {
    const target = fixture(3, ['B', 'B', 'B', 'B', 'B', 'B'])
    const clipboard = copySelection(fixture(2, ['R', null, null, 'R']), {
      x: 0,
      y: 0,
      width: 2,
      height: 2,
    })!
    const overlay = pasteSelection(target, clipboard, 1, 0)
    expect(overlay).toMatchObject({
      ok: true,
      pattern: { cells: ['B', 'R', 'B', 'B', 'B', 'R'] },
      rect: { x: 1, y: 0, width: 2, height: 2 },
      changedIndices: [1, 5],
      clipped: 0,
      renamedColors: [],
    })
    expect(pasteSelection(target, clipboard, 1, 0, 'replace')).toMatchObject({
      ok: true,
      pattern: { cells: ['B', 'R', null, 'B', null, 'R'] },
      changedIndices: [1, 2, 4, 5],
    })
    expect(target.cells).toEqual(['B', 'B', 'B', 'B', 'B', 'B'])
  })

  it('clips at every edge and merges only colors that land on the board', () => {
    const target = fixture(2, [null, null, null, null], [red])
    const clipboard = copySelection(fixture(2, ['B', 'B', 'B', 'R']), {
      x: 0,
      y: 0,
      width: 2,
      height: 2,
    })!
    const topLeft = pasteSelection(target, clipboard, -1, -1)
    expect(topLeft).toMatchObject({
      ok: true,
      pattern: { cells: ['R', null, null, null], palette: [red] },
      rect: { x: 0, y: 0, width: 1, height: 1 },
      clipped: 3,
    })
    expect(pasteSelection(target, clipboard, 1, 1)).toMatchObject({
      ok: true,
      pattern: { cells: [null, null, null, 'B'], palette: [red, blue] },
      rect: { x: 1, y: 1, width: 1, height: 1 },
      clipped: 3,
    })
    const outside = pasteSelection(target, clipboard, 3, 3)
    expect(outside).toMatchObject({ ok: true, rect: null, changedIndices: [], clipped: 4 })
    if (outside.ok) expect(outside.pattern).toBe(target)
  })

  it('reuses matching ID/RGB case-insensitively and preserves target material names', () => {
    const target = fixture(1, [null], [{ id: 'R', name: '目标红色', hex: '#ff0000' }])
    const clipboard = copySelection(fixture(1, ['R']), { x: 0, y: 0, width: 1, height: 1 })!
    const result = pasteSelection(target, clipboard, 0, 0)
    expect(result).toMatchObject({ ok: true, pattern: { cells: ['R'] }, renamedColors: [] })
    if (result.ok) expect(result.pattern.palette).toBe(target.palette)
    const sameRGB = { ...clipboard, palette: [{ ...red, id: 'other' }], cells: ['other'] }
    expect(pasteSelection(target, sameRGB, 0, 0)).toMatchObject({
      ok: true,
      pattern: { cells: ['other'], palette: [...target.palette, { ...red, id: 'other' }] },
    })
  })

  it('aliases colliding IDs without redefining target colors and reuses an existing alias', () => {
    const target = fixture(
      2,
      ['R', null],
      [
        { ...red, hex: '#00FF00' },
        { ...red, id: 'clip_1_R', hex: '#000000' },
      ],
    )
    const clipboard = copySelection(fixture(1, ['R']), { x: 0, y: 0, width: 1, height: 1 })!
    const result = pasteSelection(target, clipboard, 1, 0)
    expect(result).toMatchObject({
      ok: true,
      pattern: {
        cells: ['R', 'clip_2_R'],
        palette: [...target.palette, { ...red, id: 'clip_2_R' }],
      },
      renamedColors: [{ from: 'R', to: 'clip_2_R' }],
    })
    if (!result.ok) throw new Error(result.error)
    const repeated = pasteSelection(result.pattern, clipboard, 1, 0)
    expect(repeated).toMatchObject({ ok: true, changedIndices: [] })
    if (repeated.ok) expect(repeated.pattern).toBe(result.pattern)
    expect(target.palette[0].hex).toBe('#00FF00')
  })

  it('avoids nested aliases, bounds long identifiers and never uses a reserved source ID', () => {
    const original = 'A'.repeat(40)
    const clipboard = {
      width: 2,
      height: 1,
      cells: [original, 'clip_1_' + 'A'.repeat(33)],
      palette: [
        { ...red, id: original },
        { ...blue, id: 'clip_1_' + 'A'.repeat(33) },
      ],
    }
    const result = pasteSelection(
      fixture(2, [null, null], [{ ...blue, id: original }]),
      clipboard,
      0,
      0,
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.pattern.cells[0]).not.toBe(result.pattern.cells[1])
    expect(result.pattern.palette.every((color) => color.id.length <= 40)).toBe(true)
    const aliased = {
      width: 1,
      height: 1,
      cells: ['clip_3_R'],
      palette: [{ ...red, id: 'clip_3_R' }],
    }
    expect(
      pasteSelection(fixture(1, [null], [{ ...blue, id: 'clip_3_R' }]), aliased, 0, 0),
    ).toMatchObject({
      ok: true,
      renamedColors: [{ from: 'clip_3_R', to: 'clip_1_R' }],
    })
  })

  it('rejects palette overflow atomically but permits a fully clipped color at the limit', () => {
    const palette = Array.from({ length: 256 }, (_, i) => ({ ...red, id: `C${i}` }))
    const target = fixture(2, ['C0', 'C1'], palette)
    const clipboard = { width: 2, height: 1, cells: [null, 'B'], palette: [blue] }
    expect(pasteSelection(target, clipboard, 0, 0, 'replace')).toMatchObject({ ok: false })
    expect(target.cells).toEqual(['C0', 'C1'])
    expect(target.palette).toHaveLength(256)
    expect(pasteSelection(target, clipboard, 1, 0, 'replace')).toMatchObject({
      ok: true,
      pattern: { cells: ['C0', null] },
      clipped: 1,
    })
  })

  it('keeps identity for unchanged cells and rejects malformed clipboard data or coordinates', () => {
    const target = fixture(1, ['R'])
    const clipboard = copySelection(target, { x: 0, y: 0, width: 1, height: 1 })!
    const same = pasteSelection(target, clipboard, 0, 0)
    if (same.ok) expect(same.pattern).toBe(target)
    else throw new Error(same.error)
    expect(pasteSelection(target, clipboard, NaN, 0)).toMatchObject({ ok: false })
    expect(pasteSelection(target, { ...clipboard, cells: [] }, 0, 0)).toMatchObject({ ok: false })
    expect(pasteSelection(target, { ...clipboard, palette: [] }, 0, 0)).toMatchObject({ ok: false })
    expect(pasteSelection(target, { ...clipboard, width: 0 }, 0, 0)).toMatchObject({ ok: false })
  })
})
