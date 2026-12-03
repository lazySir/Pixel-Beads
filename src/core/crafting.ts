import type { Project } from '../types'

const BOARD_SIZE = 29

export interface CraftBoard {
  index: number
  row: number
  column: number
  x: number
  y: number
  width: number
  height: number
  total: number
  completed: number
}

function boardBounds(project: Project, index: number): CraftBoard | null {
  const columns = Math.ceil(project.width / BOARD_SIZE)
  const rows = Math.ceil(project.height / BOARD_SIZE)
  if (!Number.isInteger(index) || index < 0 || index >= columns * rows) return null
  const row = Math.floor(index / columns)
  const column = index % columns
  const x = column * BOARD_SIZE
  const y = row * BOARD_SIZE
  return {
    index,
    row,
    column,
    x,
    y,
    width: Math.min(BOARD_SIZE, project.width - x),
    height: Math.min(BOARD_SIZE, project.height - y),
    total: 0,
    completed: 0,
  }
}

function matchesColor(project: Project, index: number, focusColor: string | null): boolean {
  const color = project.cells[index]
  return color !== null && color !== undefined && (focusColor === null || color === focusColor)
}

/** Row-major 29 × 29 boards, including clipped and empty edge boards. */
export function craftBoards(project: Project, focusColor: string | null = null): CraftBoard[] {
  const count = Math.ceil(project.width / BOARD_SIZE) * Math.ceil(project.height / BOARD_SIZE)
  const done = new Set(project.completed)
  return Array.from({ length: count }, (_, index) => {
    const board = boardBounds(project, index)!
    for (let y = board.y; y < board.y + board.height; y++) {
      for (let x = board.x; x < board.x + board.width; x++) {
        const cell = y * project.width + x
        if (!matchesColor(project, cell, focusColor)) continue
        board.total++
        if (done.has(cell)) board.completed++
      }
    }
    return board
  })
}

/** Navigate within one board and color, wrapping without changing progress. */
export function nextCraftCell(
  project: Project,
  boardIndex: number,
  cursor: number | null,
  direction: 1 | -1,
  focusColor: string | null = null,
): number | null {
  const board = boardBounds(project, boardIndex)
  if (!board) return null
  const done = new Set(project.completed)
  const pending: number[] = []
  for (let y = board.y; y < board.y + board.height; y++) {
    for (let x = board.x; x < board.x + board.width; x++) {
      const index = y * project.width + x
      if (matchesColor(project, index, focusColor) && !done.has(index)) pending.push(index)
    }
  }
  if (!pending.length) return null
  if (direction === 1) {
    return (cursor === null ? undefined : pending.find((index) => index > cursor)) ?? pending[0]
  }
  for (let i = pending.length - 1; i >= 0; i--) {
    if (cursor === null || pending[i] < cursor) return pending[i]
  }
  return pending[pending.length - 1]
}

/** Only returns unfinished global indices; callers merge these into progress. */
export function pendingCraftRow(
  project: Project,
  boardIndex: number,
  localRow: number,
  focusColor: string | null = null,
): number[] {
  const board = boardBounds(project, boardIndex)
  if (!board || !Number.isInteger(localRow) || localRow < 0 || localRow >= board.height) return []
  const done = new Set(project.completed)
  const indices: number[] = []
  for (let x = board.x; x < board.x + board.width; x++) {
    const index = (board.y + localRow) * project.width + x
    if (matchesColor(project, index, focusColor) && !done.has(index)) indices.push(index)
  }
  return indices
}
