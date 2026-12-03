import { describe, expect, it } from 'vitest'
import { PALETTES } from './palettes'
import { TEMPLATES } from './templates'

describe('offline creative data', () => {
  it('provides distinct usable colors for all three Studio palette sizes', () => {
    for (const size of [48, 64, 96]) {
      const palette = PALETTES.find((item) => item.id === `studio-${size}`)
      expect(palette, `Missing Studio ${size}`).toBeDefined()
      expect(palette!.colors).toHaveLength(size)
      expect(new Set(palette!.colors.map((color) => color.id)).size).toBe(size)
      expect(new Set(palette!.colors.map((color) => color.hex)).size).toBe(size)
      for (const color of palette!.colors) {
        expect(color.hex).toMatch(/^#[0-9a-f]{6}$/i)
        expect(color.name.length).toBeGreaterThan(0)
      }
    }
  })

  it('keeps shared color identifiers stable when the palette expands', () => {
    expect(PALETTES.length).toBeGreaterThanOrEqual(3)
    const largest = PALETTES.find((item) => item.id === 'studio-96')!
    for (const palette of PALETTES.filter((item) => item.id.startsWith('studio-'))) {
      for (const color of palette.colors) {
        expect(largest.colors.find((item) => item.id === color.id)).toEqual(color)
      }
    }
  })

  it('loads the licensed MARD reference using source codes without rewriting color values', () => {
    const palette = PALETTES.find((item) => item.id === 'mard-221')
    expect(palette).toBeDefined()
    expect(palette!.colors).toHaveLength(221)
    expect(new Set(palette!.colors.map((color) => color.id)).size).toBe(221)
    expect(palette!.colors.find((color) => color.id === 'A1')?.hex).toBe('#FAF4C8')
    expect(palette!.colors.find((color) => color.id === 'M15')?.hex).toBe('#757D78')
    for (const color of palette!.colors) {
      expect(color.id).toMatch(/^[A-HM]\d+$/)
      expect(color.hex).toMatch(/^#[0-9A-F]{6}$/)
    }
  })

  it('loads every template without missing cells or unknown color references', () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(8)
    expect(TEMPLATES.length).toBeLessThanOrEqual(12)
    expect(new Set(TEMPLATES.map((item) => item.id)).size).toBe(TEMPLATES.length)
    const knownColors = new Map(
      PALETTES.flatMap((item) => item.colors).map((color) => [color.id, color]),
    )
    for (const template of TEMPLATES) {
      const { width, height, cells, palette } = template.pattern
      expect(cells.length, template.id).toBe(width * height)
      expect(
        cells.some((cell) => cell !== null),
        template.id,
      ).toBe(true)
      expect(
        cells.some((cell) => cell === null),
        template.id,
      ).toBe(true)
      expect(template.background).toMatch(/^#[0-9a-f]{6}$/i)
      const available = new Set(palette.map((color) => color.id))
      for (const cell of cells) {
        if (cell !== null) expect(available.has(cell), `${template.id}: ${cell}`).toBe(true)
      }
      for (const color of palette) expect(knownColors.get(color.id)).toEqual(color)
    }
  })

  it('opens a centered 32 by 32 fox with an empty border as the starter design', () => {
    expect(TEMPLATES[0]?.id).toBe('fox')
    const { width, height, cells } = TEMPLATES[0].pattern
    expect([width, height]).toEqual([32, 32])
    for (let i = 0; i < 32; i++) {
      expect(cells[i]).toBeNull()
      expect(cells[31 * 32 + i]).toBeNull()
      expect(cells[i * 32]).toBeNull()
      expect(cells[i * 32 + 31]).toBeNull()
    }
    const filled = cells.flatMap((cell, index) => (cell ? [index] : []))
    const centerX = filled.reduce((total, index) => total + (index % width), 0) / filled.length
    expect(centerX).toBeGreaterThan(13)
    expect(centerX).toBeLessThan(18)
  })
})
