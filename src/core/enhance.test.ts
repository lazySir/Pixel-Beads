import { describe, expect, it } from 'vitest'
import type { BeadColor, Pattern } from '../types'
import { cropImageData, remapPalette, removeIsolatedCells } from './enhance'

const sourcePalette: BeadColor[] = [
  { id: 'PB001', name: '红色', hex: '#FF0000' },
  { id: 'PB002', name: '蓝色', hex: '#0000FF' },
]
const targetPalette: BeadColor[] = [
  { id: 'A1', name: 'Red', hex: '#F90000' },
  { id: 'B1', name: 'Blue', hex: '#0000F9' },
  { id: 'C1', name: 'White', hex: '#FFFFFF' },
]
const pattern = (width: number, cells: Pattern['cells']): Pattern => ({
  width,
  height: cells.length / width,
  cells,
  palette: sourcePalette,
})

describe('palette remapping', () => {
  it('honors the color limit using only available swatches without filling transparent cells', () => {
    const source = pattern(2, ['PB001', null, 'PB002', 'PB001'])
    const mapped = remapPalette(source, targetPalette, 1)
    expect(new Set(mapped.cells.filter(Boolean)).size).toBe(1)
    expect(mapped.cells[1]).toBeNull()
    expect(mapped.cells[0]).toBe('A1')
    expect(mapped.palette).toEqual(targetPalette)
    expect(remapPalette(source, [targetPalette[1]], 2).cells).toEqual(['B1', null, 'B1', 'B1'])
    expect(() => remapPalette(source, targetPalette, NaN)).toThrow()
  })
  it('maps occupied colors to target IDs, preserves transparency and keeps the full editable palette', () => {
    const source = pattern(2, ['PB001', null, 'PB002', 'PB001'])
    const mapped = remapPalette(source, targetPalette)
    expect(mapped.cells).toEqual(['A1', null, 'B1', 'A1'])
    expect(mapped.palette).toEqual(targetPalette)
    expect(mapped.width).toBe(2)
    expect(mapped.height).toBe(2)
    expect(source.cells).toEqual(['PB001', null, 'PB002', 'PB001'])
    expect(source.palette).toEqual(sourcePalette)
  })

  it('replaces the palette for a blank pattern and rejects unusable palettes or missing source colors', () => {
    expect(remapPalette(pattern(1, [null]), targetPalette).palette).toEqual(targetPalette)
    expect(() => remapPalette(pattern(1, ['PB001']), [])).toThrow()
    expect(() => remapPalette(pattern(1, ['missing']), targetPalette)).toThrow()
  })
})

describe('isolated cell cleanup', () => {
  it('removes single-color islands without treating diagonal or different-colored cells as neighbors', () => {
    const source = pattern(3, ['PB001', 'PB001', null, null, 'PB002', null, 'PB001', null, 'PB001'])
    expect(removeIsolatedCells(source).cells).toEqual([
      'PB001',
      'PB001',
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ])
    expect(source.cells).toEqual([
      'PB001',
      'PB001',
      null,
      null,
      'PB002',
      null,
      'PB001',
      null,
      'PB001',
    ])
  })

  it('uses the original neighbors for the whole pass so clearing endpoints does not clear their center', () => {
    const source = pattern(3, ['PB001', 'PB001', 'PB001'])
    expect(removeIsolatedCells(source, 2).cells).toEqual([null, 'PB001', null])
  })

  it('does not connect the end of a row to the start of the next row', () => {
    expect(removeIsolatedCells(pattern(2, [null, 'PB001', 'PB001', null])).cells).toEqual([
      null,
      null,
      null,
      null,
    ])
  })

  it('leaves the pattern unchanged when no cleanup is needed and validates thresholds', () => {
    const source = pattern(2, ['PB001', 'PB001'])
    expect(removeIsolatedCells(source)).toBe(source)
    expect(removeIsolatedCells(source, 0)).toBe(source)
    expect(() => removeIsolatedCells(source, -1)).toThrow()
    expect(() => removeIsolatedCells(source, 1.5)).toThrow()
    expect(() => removeIsolatedCells(source, 5)).toThrow()
  })
})

describe('normalized image cropping', () => {
  const source = {
    width: 4,
    height: 2,
    data: new Uint8ClampedArray([
      10, 1, 2, 255, 20, 3, 4, 128, 30, 5, 6, 255, 40, 7, 8, 255, 50, 9, 10, 255, 60, 11, 12, 0, 70,
      13, 14, 255, 80, 15, 16, 255,
    ]),
  }

  it('crops the normalized subject region while preserving exact RGBA values', () => {
    const result = cropImageData(source, { x: 0.25, y: 0, width: 0.5, height: 1 })
    expect(result.width).toBe(2)
    expect(result.height).toBe(2)
    expect([...result.data]).toEqual([20, 3, 4, 128, 30, 5, 6, 255, 60, 11, 12, 0, 70, 13, 14, 255])
  })

  it('clips overlapping regions and includes partially covered source pixels', () => {
    const clipped = cropImageData(source, { x: -0.25, y: 0.5, width: 0.75, height: 1 })
    expect(clipped.width).toBe(2)
    expect(clipped.height).toBe(1)
    expect([...clipped.data]).toEqual([50, 9, 10, 255, 60, 11, 12, 0])
    const partial = cropImageData(source, { x: 0.26, y: 0.01, width: 0.01, height: 0.01 })
    expect(partial.width).toBe(1)
    expect(partial.height).toBe(1)
    expect([...partial.data]).toEqual([20, 3, 4, 128])
  })

  it('returns independent pixel data even when the crop covers the entire image', () => {
    const result = cropImageData(source, { x: 0, y: 0, width: 1, height: 1 })
    expect(result.data).toEqual(source.data)
    expect(result.data).not.toBe(source.data)
    result.data[0] = 255
    expect(source.data[0]).toBe(10)
  })

  it('rejects empty or malformed crop requests', () => {
    expect(() => cropImageData(source, { x: 1, y: 0, width: 0.1, height: 1 })).toThrow()
    expect(() => cropImageData(source, { x: 0, y: 0, width: 0, height: 1 })).toThrow()
    expect(() => cropImageData(source, { x: NaN, y: 0, width: 1, height: 1 })).toThrow()
    expect(() =>
      cropImageData(
        { ...source, data: new Uint8ClampedArray(2) },
        { x: 0, y: 0, width: 1, height: 1 },
      ),
    ).toThrow()
  })
})
