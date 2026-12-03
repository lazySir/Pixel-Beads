import { describe, expect, it } from 'vitest'
import type { Pattern } from '../types'
import {
  countColors,
  floodFill,
  lineIndices,
  paintCells,
  rectangleIndices,
  replaceColor,
  resizePattern,
  transformPattern,
} from './pattern'

const palette = [
  { id: 'red', name: 'Red', hex: '#FF0000' },
  { id: 'blue', name: 'Blue', hex: '#0000FF' },
]
const fixture = (width: number, cells: Pattern['cells']): Pattern => ({
  width,
  height: cells.length / width,
  cells,
  palette,
})

describe('pattern editing', () => {
  it('counts occupied cells, ignores empty cells, and sorts by use', () => {
    expect(countColors(fixture(2, ['blue', 'red', 'blue', null]))).toEqual([
      { color: palette[1], count: 2, percentage: 200 / 3 },
      { color: palette[0], count: 1, percentage: 100 / 3 },
    ])
    expect(countColors(fixture(1, [null]))).toEqual([])
  })

  it('paints only valid integral cell indexes without mutating the input', () => {
    const source = fixture(2, ['red', null, null, 'blue'])
    expect(paintCells(source, [-1, 1, 1.2, 10], 'blue').cells).toEqual([
      'red',
      'blue',
      null,
      'blue',
    ])
    expect(source.cells).toEqual(['red', null, null, 'blue'])
  })

  it('fills only the connected four-neighbor region', () => {
    const source = fixture(3, ['red', 'blue', 'red', 'red', 'blue', 'red', 'blue', 'red', 'red'])
    expect(floodFill(source, 0, 0, null).cells).toEqual([
      null,
      'blue',
      'red',
      null,
      'blue',
      'red',
      'blue',
      'red',
      'red',
    ])
    expect(floodFill(source, -1, 0, null)).toBe(source)
    expect(floodFill(source, 0, 0, 'red')).toBe(source)
  })

  it('draws inclusive lines and clips cells outside the board', () => {
    expect(lineIndices(4, 3, -1, -1, 3, 3)).toEqual([0, 5, 10])
    expect(lineIndices(4, 3, 3, 1, 0, 1)).toEqual([7, 6, 5, 4])
    expect(lineIndices(4, 3, 2, 2, 2, 2)).toEqual([10])
  })

  it('draws rectangle outlines with reversed corners and no duplicate corners', () => {
    expect([...rectangleIndices(4, 4, 2, 2, 0, 0)].sort((a, b) => a - b)).toEqual([
      0, 1, 2, 4, 6, 8, 9, 10,
    ])
    expect(rectangleIndices(4, 4, 1, 1, 1, 3)).toEqual([5, 9, 13])
  })

  it('rotates clockwise and updates rectangular dimensions', () => {
    const source = fixture(3, ['a', 'b', 'c', 'd', 'e', 'f'])
    const rotated = transformPattern(source, 'rotate')
    expect(rotated.width).toBe(2)
    expect(rotated.height).toBe(3)
    expect(rotated.cells).toEqual(['d', 'a', 'e', 'b', 'f', 'c'])
    expect(source.cells).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(transformPattern(source, 'flipH').cells).toEqual(['c', 'b', 'a', 'f', 'e', 'd'])
    expect(transformPattern(source, 'flipV').cells).toEqual(['d', 'e', 'f', 'a', 'b', 'c'])
  })

  it('replaces all occurrences while preserving other colors and empty cells', () => {
    expect(replaceColor(fixture(2, ['red', null, 'blue', 'red']), 'red', 'blue').cells).toEqual([
      'blue',
      null,
      'blue',
      'blue',
    ])
  })

  it('resizes using nearest cells so artwork scales without introducing colors', () => {
    expect(resizePattern(fixture(2, ['red', 'blue']), 4, 2).cells).toEqual([
      'red',
      'red',
      'blue',
      'blue',
      'red',
      'red',
      'blue',
      'blue',
    ])
    expect(() => resizePattern(fixture(1, ['red']), 0, 1)).toThrow()
  })
})
