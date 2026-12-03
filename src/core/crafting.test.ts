import { describe, expect, it } from 'vitest'
import type { Project } from '../types'
import { craftBoards, nextCraftCell, pendingCraftRow } from './crafting'

function project(width: number, height: number, cells: Record<number, string> = {}): Project {
  return {
    id: 'craft-fixture',
    name: '跟拼测试',
    width,
    height,
    cells: Array.from({ length: width * height }, (_, index) => cells[index] ?? null),
    palette: [
      { id: 'A', name: '红', hex: '#FF0000' },
      { id: 'B', name: '蓝', hex: '#0000FF' },
    ],
    paletteId: 'test',
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
    beadSize: 5,
    completed: [],
  }
}

describe('crafting boards', () => {
  it('clips edge boards and keeps global positions without counting transparent cells', () => {
    const p = project(30, 30, { 0: 'A', 28: 'B', 29: 'A', 870: 'B', 899: 'A' })
    p.completed = [0, 899]
    expect(craftBoards(p)).toEqual([
      { index: 0, row: 0, column: 0, x: 0, y: 0, width: 29, height: 29, total: 2, completed: 1 },
      { index: 1, row: 0, column: 1, x: 29, y: 0, width: 1, height: 29, total: 1, completed: 0 },
      { index: 2, row: 1, column: 0, x: 0, y: 29, width: 29, height: 1, total: 1, completed: 0 },
      { index: 3, row: 1, column: 1, x: 29, y: 29, width: 1, height: 1, total: 1, completed: 1 },
    ])
  })

  it('counts only the focused color and deduplicates completion records', () => {
    const p = project(2, 2, { 0: 'A', 1: 'B', 2: 'A' })
    p.completed = [0, 0, 1, 3, 99]
    expect(craftBoards(p, 'A')[0]).toMatchObject({ total: 2, completed: 1 })
    expect(craftBoards(p, 'B')[0]).toMatchObject({ total: 1, completed: 1 })
    expect(craftBoards(p, 'missing')[0]).toMatchObject({ total: 0, completed: 0 })
  })
})

describe('unfinished bead navigation', () => {
  it('skips transparent, completed, other-color and other-board cells', () => {
    const p = project(30, 2, { 0: 'A', 1: 'B', 2: 'A', 29: 'A', 30: 'A', 31: 'A', 59: 'A' })
    p.completed = [0, 30]
    expect(nextCraftCell(p, 0, null, 1, 'A')).toBe(2)
    expect(nextCraftCell(p, 0, 2, 1, 'A')).toBe(31)
    expect(nextCraftCell(p, 1, null, 1, 'A')).toBe(29)
    expect(nextCraftCell(p, 1, 29, 1, 'A')).toBe(59)
  })

  it('wraps in both directions and starts at the matching edge without a cursor', () => {
    const p = project(4, 1, { 0: 'A', 2: 'A', 3: 'A' })
    expect(nextCraftCell(p, 0, 3, 1)).toBe(0)
    expect(nextCraftCell(p, 0, 0, -1)).toBe(3)
    expect(nextCraftCell(p, 0, null, -1)).toBe(3)
    expect(nextCraftCell(p, 0, 1, 1)).toBe(2)
    expect(nextCraftCell(p, 0, 1, -1)).toBe(0)
  })

  it('returns the same remaining bead when it is the only target', () => {
    const p = project(2, 1, { 1: 'A' })
    expect(nextCraftCell(p, 0, 1, 1)).toBe(1)
    expect(nextCraftCell(p, 0, 1, -1)).toBe(1)
  })

  it('returns no target for an empty board, finished color or invalid board', () => {
    const p = project(30, 1, { 0: 'A', 1: 'B' })
    p.completed = [0]
    expect(nextCraftCell(p, 0, null, 1, 'A')).toBeNull()
    expect(nextCraftCell(p, 1, null, 1)).toBeNull()
    expect(nextCraftCell(p, 99, null, -1)).toBeNull()
    expect(nextCraftCell(p, -1, null, 1)).toBeNull()
    expect(nextCraftCell(p, 0.5, null, 1)).toBeNull()
  })
})

describe('marking a board row', () => {
  it('returns only unfinished cells of the current row, board and focused color', () => {
    const p = project(30, 30, { 0: 'A', 1: 'A', 2: 'B', 29: 'A', 30: 'A', 870: 'A', 899: 'A' })
    p.completed = [0]
    expect(pendingCraftRow(p, 0, 0, 'A')).toEqual([1])
    expect(pendingCraftRow(p, 0, 0)).toEqual([1, 2])
    expect(pendingCraftRow(p, 1, 0, 'A')).toEqual([29])
    expect(pendingCraftRow(p, 2, 0, 'A')).toEqual([870])
    expect(pendingCraftRow(p, 3, 0, 'A')).toEqual([899])
    expect(p.completed).toEqual([0])
    expect(p.cells[29]).toBe('A')
  })

  it('is safe to apply twice without toggling completed cells', () => {
    const p = project(3, 1, { 0: 'A', 1: 'A', 2: 'B' })
    p.completed = [0]
    p.completed = [...p.completed, ...pendingCraftRow(p, 0, 0, 'A')]
    expect(p.completed).toEqual([0, 1])
    expect(pendingCraftRow(p, 0, 0, 'A')).toEqual([])
  })

  it('rejects rows beyond edge boards without affecting adjacent boards', () => {
    const p = project(30, 30, { 899: 'A' })
    expect(pendingCraftRow(p, 3, 1)).toEqual([])
    expect(pendingCraftRow(p, 3, -1)).toEqual([])
    expect(pendingCraftRow(p, 3, 0.5)).toEqual([])
    expect(pendingCraftRow(p, 4, 0)).toEqual([])
  })
})
