import { describe, expect, it } from 'vitest'
import { contrastText, hexToRgb, nearestColor } from './color'

describe('color matching', () => {
  it('parses shorthand and full hex colors', () => {
    expect(hexToRgb('#fA0')).toEqual([255, 170, 0])
    expect(hexToRgb('#12aBCd')).toEqual([18, 171, 205])
    expect(() => hexToRgb('not-a-color')).toThrow()
  })

  it('chooses exact colors and a perceptually close palette color', () => {
    const palette = [
      { id: 'black', name: 'Black', hex: '#000000' },
      { id: 'orange', name: 'Orange', hex: '#F68C35' },
      { id: 'white', name: 'White', hex: '#FFFFFF' },
    ]
    expect(nearestColor([246, 140, 53], palette).id).toBe('orange')
    expect(nearestColor([242, 138, 58], palette).id).toBe('orange')
    expect(nearestColor([245, 245, 245], palette).id).toBe('white')
    expect(() => nearestColor([0, 0, 0], [])).toThrow()
  })

  it('chooses readable foreground colors for light and dark backgrounds', () => {
    expect(contrastText('#FFFFFF').toLowerCase()).toBe('#1f2937')
    expect(contrastText('#101020').toLowerCase()).toBe('#ffffff')
  })
})
