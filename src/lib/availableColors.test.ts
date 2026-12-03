import { afterEach, describe, expect, it, vi } from 'vitest'
import { availableColors, readAvailability, saveAvailability } from './availableColors'
import { PALETTES } from '../data/palettes'

describe('available palette preferences', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('defaults to all colors, rejects an empty set, and never creates unrecognized swatches', () => {
    const palette = PALETTES[0]
    expect(availableColors(palette, {})).toEqual(palette.colors)
    expect(availableColors(palette, { [palette.id]: [palette.colors[1].id, 'unknown'] })).toEqual([
      palette.colors[1],
    ])
    expect(availableColors(palette, { [palette.id]: [] })).toEqual([])
  })
  it('restores valid per-palette choices and recovers from damaged or obsolete preferences', () => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    })
    expect(readAvailability()).toEqual({})
    const value = { [PALETTES[0].id]: [PALETTES[0].colors[0].id] }
    saveAvailability(value)
    expect(readAvailability()).toEqual(value)
    data.set('pixel-beads:available-colors:v1', '{broken')
    expect(readAvailability()).toEqual({})
    data.set(
      'pixel-beads:available-colors:v1',
      JSON.stringify({ [PALETTES[0].id]: ['unknown'], rogue: ['x'] }),
    )
    expect(readAvailability()).toEqual({})
    expect(() => saveAvailability({ [PALETTES[0].id]: [] })).toThrow(/至少/)
  })
})
