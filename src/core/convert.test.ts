import { describe, expect, it } from 'vitest'
import type { BeadColor, ConvertOptions } from '../types'
import { convertImageData } from './convert'

const palette: BeadColor[] = [
  { id: 'black', name: 'Black', hex: '#000000' },
  { id: 'white', name: 'White', hex: '#FFFFFF' },
  { id: 'red', name: 'Red', hex: '#FF0000' },
  { id: 'gray', name: 'Gray', hex: '#808080' },
]
const options: ConvertOptions = {
  width: 2,
  height: 2,
  maxColors: 4,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  dithering: false,
  removeBackground: false,
  backgroundTolerance: 12,
}
const image = (width: number, pixels: number[][]) => ({
  width,
  height: pixels.length / width,
  data: new Uint8ClampedArray(pixels.flat()),
})

describe('image conversion', () => {
  it('matches palette IDs and preserves transparency without mutating inputs', () => {
    const source = image(2, [
      [255, 0, 0, 255],
      [0, 0, 0, 0],
      [255, 255, 255, 255],
      [0, 0, 0, 255],
    ])
    expect(convertImageData(source, palette, options).cells).toEqual([
      'red',
      null,
      'white',
      'black',
    ])
    expect(source.data[3]).toBe(255)
    expect(palette).toHaveLength(4)
  })

  it('area-averages downsampling and uses nearest pixels when enlarging', () => {
    const source = image(2, [
      [0, 0, 0, 255],
      [255, 255, 255, 255],
    ])
    expect(convertImageData(source, palette, { ...options, width: 1, height: 1 }).cells).toEqual([
      'gray',
    ])
    expect(convertImageData(source, palette, { ...options, width: 4, height: 1 }).cells).toEqual([
      'black',
      'black',
      'white',
      'white',
    ])
  })

  it('does not mix invisible RGB values into downsampled visible colors', () => {
    const source = image(2, [
      [255, 0, 0, 255],
      [0, 0, 255, 0],
    ])
    expect(convertImageData(source, palette, { ...options, width: 1, height: 1 }).cells).toEqual([
      'red',
    ])
  })

  it('limits output colors and favors the dominant image color', () => {
    const source = image(2, [
      [255, 0, 0, 255],
      [255, 0, 0, 255],
      [255, 0, 0, 255],
      [0, 0, 0, 255],
    ])
    expect(convertImageData(source, palette, { ...options, maxColors: 1 }).cells).toEqual([
      'red',
      'red',
      'red',
      'red',
    ])
  })

  it('keeps the requested color budget across a larger multicolor image', () => {
    const data = new Uint8ClampedArray(512 * 512 * 4)
    for (let index = 0; index < 512 * 512; index++) {
      const x = index % 512,
        y = Math.floor(index / 512)
      data[index * 4] = x < 256 ? 255 : 0
      data[index * 4 + 1] = y < 256 ? 255 : 0
      data[index * 4 + 2] = y < 256 ? 255 : 0
      data[index * 4 + 3] = 255
    }
    const converted = convertImageData({ width: 512, height: 512, data }, palette, {
      ...options,
      width: 128,
      height: 128,
      maxColors: 2,
      dithering: true,
    })
    expect(converted.cells).toHaveLength(16384)
    expect(new Set(converted.cells).size).toBe(2)
    expect(converted.palette).toEqual(palette)
  })

  it('applies brightness, contrast, and saturation before palette matching', () => {
    const source = image(1, [[128, 128, 128, 255]])
    expect(
      convertImageData(source, palette, { ...options, width: 1, height: 1, brightness: 100 }).cells,
    ).toEqual(['white'])
    expect(
      convertImageData(source, palette, { ...options, width: 1, height: 1, brightness: -100 })
        .cells,
    ).toEqual(['black'])
    const red = image(1, [[255, 0, 0, 255]])
    expect(
      convertImageData(red, palette, { ...options, width: 1, height: 1, saturation: -100 })
        .cells[0],
    ).not.toBe('red')
    expect(
      convertImageData(image(1, [[210, 210, 210, 255]]), palette, {
        ...options,
        width: 1,
        height: 1,
        contrast: 100,
      }).cells,
    ).toEqual(['white'])
  })

  it('removes only edge-connected background while preserving an enclosed hole', () => {
    const white = [255, 255, 255, 255],
      black = [0, 0, 0, 255]
    const source = image(5, [
      white,
      white,
      white,
      white,
      white,
      white,
      black,
      black,
      black,
      white,
      white,
      black,
      white,
      black,
      white,
      white,
      black,
      black,
      black,
      white,
      white,
      white,
      white,
      white,
      white,
    ])
    const converted = convertImageData(source, palette, {
      ...options,
      width: 5,
      height: 5,
      removeBackground: true,
    })
    expect(converted.cells).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      'black',
      'black',
      'black',
      null,
      null,
      'black',
      'white',
      'black',
      null,
      null,
      'black',
      'black',
      'black',
      null,
      null,
      null,
      null,
      null,
      null,
    ])
  })

  it('honors background tolerance and keeps an existing transparent silhouette', () => {
    const source = image(3, [
      [255, 255, 255, 255],
      [240, 240, 240, 255],
      [255, 255, 255, 255],
    ])
    expect(
      convertImageData(source, palette, {
        ...options,
        width: 3,
        height: 1,
        removeBackground: true,
        backgroundTolerance: 0,
      }).cells,
    ).toEqual([null, 'white', null])
    expect(
      convertImageData(source, palette, {
        ...options,
        width: 3,
        height: 1,
        removeBackground: true,
        backgroundTolerance: 10,
      }).cells,
    ).toEqual([null, null, null])
    const transparent = [0, 0, 0, 0]
    const isolated = image(3, [
      transparent,
      transparent,
      transparent,
      transparent,
      [255, 0, 0, 255],
      transparent,
      transparent,
      transparent,
      transparent,
    ])
    expect(
      convertImageData(isolated, palette, {
        ...options,
        width: 3,
        height: 3,
        removeBackground: true,
      }).cells,
    ).toEqual([null, null, null, null, 'red', null, null, null, null])
  })

  it('dithers midtones into both allowed colors without painting transparent cells', () => {
    const source = image(4, [
      [128, 128, 128, 255],
      [128, 128, 128, 255],
      [128, 128, 128, 255],
      [0, 0, 0, 0],
      [128, 128, 128, 255],
      [128, 128, 128, 255],
      [128, 128, 128, 255],
      [0, 0, 0, 0],
    ])
    const converted = convertImageData(source, palette.slice(0, 2), {
      ...options,
      width: 4,
      height: 2,
      maxColors: 2,
      dithering: true,
    })
    expect(new Set(converted.cells)).toEqual(new Set(['black', 'white', null]))
    expect(converted.cells[3]).toBeNull()
    expect(converted.cells[7]).toBeNull()
  })

  it('rejects malformed images and unsafe output dimensions', () => {
    const source = image(1, [[0, 0, 0, 255]])
    expect(() => convertImageData(source, [], options)).toThrow()
    expect(() => convertImageData(source, palette, { ...options, width: 129 })).toThrow()
    expect(() =>
      convertImageData({ ...source, data: new Uint8ClampedArray(2) }, palette, options),
    ).toThrow()
  })
})
