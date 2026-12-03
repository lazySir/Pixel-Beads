import type { BeadColor, Pattern } from '../types'

export interface SelectionRect {
  x: number
  y: number
  width: number
  height: number
}

export interface SelectionClipboard extends Pattern {
  sourcePaletteId?: string
}

export type PasteMode = 'overlay' | 'replace'

export type PasteResult =
  | {
      ok: true
      pattern: Pattern
      rect: SelectionRect | null
      changedIndices: number[]
      clipped: number
      renamedColors: { from: string; to: string }[]
    }
  | { ok: false; error: string }

export function normalizeSelection(
  width: number,
  height: number,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
): SelectionRect | null {
  if (
    ![width, height, startX, startY, endX, endY].every(Number.isSafeInteger) ||
    width < 1 ||
    height < 1
  )
    return null
  const x = Math.max(0, Math.min(startX, endX))
  const y = Math.max(0, Math.min(startY, endY))
  const right = Math.min(width - 1, Math.max(startX, endX))
  const bottom = Math.min(height - 1, Math.max(startY, endY))
  return right < x || bottom < y ? null : { x, y, width: right - x + 1, height: bottom - y + 1 }
}

function intersect(pattern: Pattern, rect: SelectionRect): SelectionRect | null {
  if (
    !Number.isSafeInteger(rect.width) ||
    !Number.isSafeInteger(rect.height) ||
    rect.width < 1 ||
    rect.height < 1
  )
    return null
  return normalizeSelection(
    pattern.width,
    pattern.height,
    rect.x,
    rect.y,
    rect.x + rect.width - 1,
    rect.y + rect.height - 1,
  )
}

export function copySelection(
  pattern: Pattern,
  rect: SelectionRect,
  sourcePaletteId?: string,
): SelectionClipboard | null {
  const area = intersect(pattern, rect)
  if (!area) return null
  const cells: Pattern['cells'] = []
  for (let y = area.y; y < area.y + area.height; y++)
    for (let x = area.x; x < area.x + area.width; x++)
      cells.push(pattern.cells[y * pattern.width + x])
  const used = new Set(cells)
  const palette = pattern.palette
    .filter((color) => used.has(color.id))
    .map((color) => ({ ...color }))
  return {
    width: area.width,
    height: area.height,
    cells,
    palette,
    ...(sourcePaletteId === undefined ? {} : { sourcePaletteId }),
  }
}

export function deleteSelection(pattern: Pattern, rect: SelectionRect): Pattern {
  const area = intersect(pattern, rect)
  if (!area) return pattern
  let cells = pattern.cells
  for (let y = area.y; y < area.y + area.height; y++)
    for (let x = area.x; x < area.x + area.width; x++) {
      const index = y * pattern.width + x
      if (cells[index] === null) continue
      if (cells === pattern.cells) cells = [...cells]
      cells[index] = null
    }
  return cells === pattern.cells ? pattern : { ...pattern, cells }
}

function validClipboard(clipboard: SelectionClipboard): boolean {
  if (
    !Number.isSafeInteger(clipboard.width) ||
    !Number.isSafeInteger(clipboard.height) ||
    clipboard.width < 1 ||
    clipboard.height < 1 ||
    clipboard.width > 128 ||
    clipboard.height > 128 ||
    clipboard.cells.length !== clipboard.width * clipboard.height ||
    clipboard.palette.length > 256
  )
    return false
  const ids = new Set<string>()
  for (const color of clipboard.palette) {
    if (
      !/^[A-Za-z0-9_-]{1,40}$/.test(color.id) ||
      !/^#[0-9a-f]{6}$/i.test(color.hex) ||
      typeof color.name !== 'string' ||
      color.name.length < 1 ||
      color.name.length > 80 ||
      ids.has(color.id)
    )
      return false
    ids.add(color.id)
  }
  return clipboard.cells.every((id) => id === null || ids.has(id))
}

export function pasteSelection(
  pattern: Pattern,
  clipboard: SelectionClipboard,
  x: number,
  y: number,
  mode: PasteMode = 'overlay',
): PasteResult {
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || !validClipboard(clipboard))
    return { ok: false, error: '选区数据或粘贴位置无效，请重新复制。' }
  const rect = intersect(pattern, { x, y, width: clipboard.width, height: clipboard.height })
  const clipped = clipboard.cells.length - (rect ? rect.width * rect.height : 0)
  const renamedColors: { from: string; to: string }[] = []
  const changedIndices: number[] = []
  if (!rect) return { ok: true, pattern, rect, clipped, renamedColors, changedIndices }

  const used = new Set<string>()
  for (let row = rect.y; row < rect.y + rect.height; row++)
    for (let column = rect.x; column < rect.x + rect.width; column++) {
      const id = clipboard.cells[(row - y) * clipboard.width + column - x]
      if (id !== null) used.add(id)
    }
  const colors = new Map(pattern.palette.map((color) => [color.id, color]))
  const reserved = new Set(clipboard.palette.map((color) => color.id))
  const mapped = new Map<string, string>()
  const added: BeadColor[] = []
  for (const source of clipboard.palette) {
    if (!used.has(source.id)) continue
    let id = source.id
    const existing = colors.get(id)
    if (existing && existing.hex.toLowerCase() !== source.hex.toLowerCase()) {
      const original = source.id.replace(/^(?:clip_\d+_)+/, '') || 'color'
      for (let number = 1; ; number++) {
        const prefix = `clip_${number}_`
        const alias = prefix + original.slice(0, 40 - prefix.length)
        const taken = colors.get(alias)
        if (
          !reserved.has(alias) &&
          (!taken || taken.hex.toLowerCase() === source.hex.toLowerCase())
        ) {
          id = alias
          break
        }
      }
      renamedColors.push({ from: source.id, to: id })
    }
    if (!colors.has(id)) {
      const color = { ...source, id }
      added.push(color)
      colors.set(id, color)
    }
    mapped.set(source.id, id)
  }
  if (colors.size > 256) return { ok: false, error: '粘贴后会超过 256 色上限，请先减少图纸颜色。' }

  let cells = pattern.cells
  for (let row = rect.y; row < rect.y + rect.height; row++)
    for (let column = rect.x; column < rect.x + rect.width; column++) {
      const source = clipboard.cells[(row - y) * clipboard.width + column - x]
      if (source === null && mode === 'overlay') continue
      const next = source === null ? null : mapped.get(source)!
      const index = row * pattern.width + column
      if (cells[index] === next) continue
      if (cells === pattern.cells) cells = [...cells]
      cells[index] = next
      changedIndices.push(index)
    }
  const palette = added.length ? [...pattern.palette, ...added] : pattern.palette
  const next =
    cells === pattern.cells && palette === pattern.palette
      ? pattern
      : { ...pattern, cells, palette }
  return { ok: true, pattern: next, rect, changedIndices, clipped, renamedColors }
}
