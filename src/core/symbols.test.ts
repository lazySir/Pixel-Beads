import { describe, expect, it } from 'vitest'
import { colorSymbol } from './symbols'
import { TEMPLATES } from '../data/templates'

describe('shared chart symbols', () => {
  it('uses stable palette positions even when brand codes skip numbers', () => {
    const { palette } = TEMPLATES[0].pattern
    expect(colorSymbol(palette, 'PB007')).toBe('4')
    expect(colorSymbol(palette, 'PB001')).toBe('1')
    expect(colorSymbol(palette, 'missing')).toBe('')
  })
  it('supports long custom IDs and three digit symbols without pretending to be a brand code', () => {
    const palette = Array.from({ length: 256 }, (_, i) => ({
      id: `custom-${i}`,
      name: '颜色',
      hex: '#123456',
    }))
    expect(colorSymbol(palette, 'custom-255')).toBe('256')
  })
})
