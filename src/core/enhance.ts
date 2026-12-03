import type { BeadColor, Pattern } from '../types'
import { hexToRgb, nearestColor } from './color'
import { convertImageData } from './convert'

export interface PixelImage {
  width: number
  height: number
  data: Uint8ClampedArray
}
export interface NormalizedCrop {
  x: number
  y: number
  width: number
  height: number
}

/** Match each used source color once while preserving every target swatch for editing. */
export function remapPalette(
  pattern: Pattern,
  targetPalette: BeadColor[],
  maxColors?: number,
): Pattern {
  if (targetPalette.length === 0) throw new Error('目标色卡至少需要一种颜色')
  const sourceColors = new Map(pattern.palette.map((color) => [color.id, color]))
  if (maxColors !== undefined) {
    if (!Number.isFinite(maxColors) || maxColors < 1) throw new Error('最大颜色数至少为 1')
    const data = new Uint8ClampedArray(pattern.cells.length * 4)
    pattern.cells.forEach((id, index) => {
      if (id === null) return
      const source = sourceColors.get(id)
      if (!source) throw new Error(`图纸引用了不存在的色号：${id}`)
      data.set([...hexToRgb(source.hex), 255], index * 4)
    })
    return convertImageData({ width: pattern.width, height: pattern.height, data }, targetPalette, {
      width: pattern.width,
      height: pattern.height,
      maxColors,
      brightness: 0,
      contrast: 0,
      saturation: 0,
      dithering: false,
      removeBackground: false,
      backgroundTolerance: 0,
    })
  }
  const replacements = new Map<string, string>()
  const cells = pattern.cells.map((id) => {
    if (id === null) return null
    if (replacements.has(id)) return replacements.get(id)!
    const source = sourceColors.get(id)
    if (!source) throw new Error(`图纸引用了不存在的色号：${id}`)
    const match = nearestColor(hexToRgb(source.hex), targetPalette).id
    replacements.set(id, match)
    return match
  })
  return { ...pattern, cells, palette: targetPalette.slice() }
}

/** One cleanup pass; adjacency always refers to the unchanged input pattern. */
export function removeIsolatedCells(pattern: Pattern, minNeighbors = 1): Pattern {
  if (!Number.isInteger(minNeighbors) || minNeighbors < 0 || minNeighbors > 4) {
    throw new Error('同色相邻格数必须是 0–4 之间的整数')
  }
  if (minNeighbors === 0) return pattern
  let cells: Pattern['cells'] | undefined
  for (let index = 0; index < pattern.cells.length; index++) {
    const id = pattern.cells[index]
    if (id === null) continue
    const x = index % pattern.width
    let neighbors = 0
    if (x > 0 && pattern.cells[index - 1] === id) neighbors++
    if (x + 1 < pattern.width && pattern.cells[index + 1] === id) neighbors++
    if (index >= pattern.width && pattern.cells[index - pattern.width] === id) neighbors++
    if (index + pattern.width < pattern.cells.length && pattern.cells[index + pattern.width] === id)
      neighbors++
    if (neighbors < minNeighbors) {
      cells ??= pattern.cells.slice()
      cells[index] = null
    }
  }
  return cells ? { ...pattern, cells } : pattern
}

/** Crop fractions of the source dimensions; overlapping bounds clip to the image. */
export function cropImageData(image: PixelImage, rect: NormalizedCrop): PixelImage {
  if (
    !Number.isInteger(image.width) ||
    !Number.isInteger(image.height) ||
    image.width < 1 ||
    image.height < 1 ||
    image.data.length !== image.width * image.height * 4
  ) {
    throw new Error('图片像素数据无效')
  }
  if (
    ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    throw new Error('裁剪区域必须包含有效的宽度和高度')
  }
  const clip = (value: number) => Math.max(0, Math.min(1, value))
  const startX = clip(rect.x),
    startY = clip(rect.y)
  const endX = clip(rect.x + rect.width),
    endY = clip(rect.y + rect.height)
  if (endX <= startX || endY <= startY) throw new Error('裁剪区域与图片没有重叠')
  const left = Math.floor(startX * image.width),
    top = Math.floor(startY * image.height)
  const right = Math.ceil(endX * image.width),
    bottom = Math.ceil(endY * image.height)
  const width = right - left,
    height = bottom - top
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    const start = ((top + y) * image.width + left) * 4
    data.set(image.data.subarray(start, start + width * 4), y * width * 4)
  }
  return { width, height, data }
}
