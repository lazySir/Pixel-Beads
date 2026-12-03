import type { BeadColor, Palette } from '../types'
import { PALETTES } from '../data/palettes'

export type Availability = Record<string, string[]>
const KEY = 'pixel-beads:available-colors:v1'

export function availableColors(palette: Palette, preferences: Availability): BeadColor[] {
  const ids = preferences[palette.id]
  if (!ids) return palette.colors
  const selected = new Set(ids)
  return palette.colors.filter((color) => selected.has(color.id))
}

export function readAvailability(): Availability {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) || '{}')
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    const result: Availability = {}
    for (const palette of PALETTES) {
      const entry = (value as Record<string, unknown>)[palette.id]
      if (!Array.isArray(entry)) continue
      const ids = palette.colors
        .filter((color) => entry.includes(color.id))
        .map((color) => color.id)
      if (ids.length) result[palette.id] = ids
    }
    return result
  } catch {
    return {}
  }
}

export function saveAvailability(value: Availability): void {
  const clean: Availability = {}
  for (const palette of PALETTES) {
    if (!value[palette.id]) continue
    const colors = availableColors(palette, value)
    if (!colors.length) throw new Error('每种色卡至少需要一种可用颜色。')
    clean[palette.id] = colors.map((color) => color.id)
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(clean))
  } catch {
    throw new Error('可用豆色已在本页应用，但浏览器无法保存此偏好。')
  }
}
