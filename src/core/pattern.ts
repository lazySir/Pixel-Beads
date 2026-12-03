import type { ColorCount, Pattern } from '../types'

export function countColors(pattern: Pattern): ColorCount[] {
  const counts = new Map<string, number>()
  let occupied = 0
  for (const cell of pattern.cells) {
    if (cell !== null) {
      counts.set(cell, (counts.get(cell) ?? 0) + 1)
      occupied++
    }
  }
  return pattern.palette
    .filter((color) => counts.has(color.id))
    .map((color) => ({
      color,
      count: counts.get(color.id)!,
      percentage: (counts.get(color.id)! * 100) / occupied,
    }))
    .sort((a, b) => b.count - a.count)
}

export function paintCells(pattern: Pattern, indices: number[], color: string | null): Pattern {
  let cells: Pattern['cells'] | undefined
  for (const index of indices) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= pattern.cells.length ||
      pattern.cells[index] === color
    )
      continue
    cells ??= pattern.cells.slice()
    cells[index] = color
  }
  return cells ? { ...pattern, cells } : pattern
}

export function floodFill(pattern: Pattern, x: number, y: number, color: string | null): Pattern {
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    y < 0 ||
    x >= pattern.width ||
    y >= pattern.height
  )
    return pattern
  const start = y * pattern.width + x
  const original = pattern.cells[start]
  if (original === color) return pattern
  const cells = pattern.cells.slice()
  const queue = [start]
  cells[start] = color
  const visit = (index: number) => {
    if (cells[index] === original) {
      cells[index] = color
      queue.push(index)
    }
  }
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const index = queue[cursor]
    const column = index % pattern.width
    if (column > 0) visit(index - 1)
    if (column + 1 < pattern.width) visit(index + 1)
    if (index >= pattern.width) visit(index - pattern.width)
    if (index + pattern.width < cells.length) visit(index + pattern.width)
  }
  return { ...pattern, cells }
}

/** Inclusive integer Bresenham line. Cells outside the board are discarded. */
export function lineIndices(
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number[] {
  if (![width, height, x0, y0, x1, y1].every(Number.isFinite) || width <= 0 || height <= 0)
    return []
  x0 = Math.round(x0)
  y0 = Math.round(y0)
  x1 = Math.round(x1)
  y1 = Math.round(y1)
  const dx = Math.abs(x1 - x0),
    dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1,
    sy = y0 < y1 ? 1 : -1
  let error = dx + dy
  const indices: number[] = []
  while (true) {
    if (x0 >= 0 && y0 >= 0 && x0 < width && y0 < height) indices.push(y0 * width + x0)
    if (x0 === x1 && y0 === y1) break
    const twiceError = 2 * error
    if (twiceError >= dy) {
      error += dy
      x0 += sx
    }
    if (twiceError <= dx) {
      error += dx
      y0 += sy
    }
  }
  return indices
}

export function rectangleIndices(
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number[] {
  if (![width, height, x0, y0, x1, y1].every(Number.isFinite)) return []
  const left = Math.round(Math.min(x0, x1)),
    right = Math.round(Math.max(x0, x1))
  const top = Math.round(Math.min(y0, y1)),
    bottom = Math.round(Math.max(y0, y1))
  const indices = new Set<number>()
  const add = (x: number, y: number) => {
    if (x >= 0 && x < width && y >= 0 && y < height) indices.add(y * width + x)
  }
  for (let x = Math.max(0, left); x <= Math.min(width - 1, right); x++) {
    add(x, top)
    add(x, bottom)
  }
  for (let y = Math.max(0, top); y <= Math.min(height - 1, bottom); y++) {
    add(left, y)
    add(right, y)
  }
  return [...indices].sort((a, b) => a - b)
}

export function transformPattern(
  pattern: Pattern,
  transform: 'rotate' | 'flipH' | 'flipV',
): Pattern {
  const width = transform === 'rotate' ? pattern.height : pattern.width
  const height = transform === 'rotate' ? pattern.width : pattern.height
  const cells: Pattern['cells'] = new Array(width * height).fill(null)
  for (let y = 0; y < pattern.height; y++) {
    for (let x = 0; x < pattern.width; x++) {
      const targetX =
        transform === 'rotate'
          ? pattern.height - y - 1
          : transform === 'flipH'
            ? pattern.width - x - 1
            : x
      const targetY =
        transform === 'rotate' ? x : transform === 'flipV' ? pattern.height - y - 1 : y
      cells[targetY * width + targetX] = pattern.cells[y * pattern.width + x]
    }
  }
  return { ...pattern, width, height, cells }
}

export function replaceColor(pattern: Pattern, from: string, to: string): Pattern {
  if (from === to || !pattern.cells.includes(from)) return pattern
  return { ...pattern, cells: pattern.cells.map((cell) => (cell === from ? to : cell)) }
}

/** Resize artwork with nearest-neighbor sampling; all colors stay in its palette. */
export function resizePattern(pattern: Pattern, width: number, height: number): Pattern {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 128 ||
    height > 128
  ) {
    throw new Error('图纸尺寸必须是 1–128 之间的整数')
  }
  if (width === pattern.width && height === pattern.height) return pattern
  const cells: Pattern['cells'] = new Array(width * height)
  for (let y = 0; y < height; y++) {
    const sourceY = Math.min(pattern.height - 1, Math.floor(((y + 0.5) * pattern.height) / height))
    for (let x = 0; x < width; x++) {
      const sourceX = Math.min(pattern.width - 1, Math.floor(((x + 0.5) * pattern.width) / width))
      cells[y * width + x] = pattern.cells[sourceY * pattern.width + sourceX]
    }
  }
  return { ...pattern, width, height, cells }
}
