import type { BeadColor } from '../types'

export type RGB = [number, number, number]
export type Lab = [number, number, number]

export function hexToRgb(hex: string): RGB {
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) throw new Error(`无效的十六进制颜色：${hex}`)
  const value =
    hex.length === 4
      ? hex
          .slice(1)
          .split('')
          .map((character) => character + character)
          .join('')
      : hex.slice(1)
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ]
}

function linearChannel(channel: number): number {
  const value = Math.max(0, Math.min(255, channel)) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

/** sRGB -> CIELAB under the D65 white point, used consistently for all matching. */
export function rgbToLab(rgb: RGB): Lab {
  const r = linearChannel(rgb[0]),
    g = linearChannel(rgb[1]),
    b = linearChannel(rgb[2])
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883
  const f = (value: number) =>
    value > 216 / 24389 ? Math.cbrt(value) : ((24389 / 27) * value + 16) / 116
  const fx = f(x),
    fy = f(y),
    fz = f(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

export function labDistanceSquared(a: Lab, b: Lab): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
}

export function nearestColor(rgb: RGB, palette: BeadColor[]): BeadColor {
  if (palette.length === 0) throw new Error('请至少选择一种色卡颜色')
  const lab = rgbToLab(rgb)
  let nearest = palette[0],
    distance = Infinity
  for (const color of palette) {
    const candidate = labDistanceSquared(lab, rgbToLab(hexToRgb(color.hex)))
    if (candidate < distance) {
      distance = candidate
      nearest = color
    }
  }
  return nearest
}

export function contrastText(hex: string): string {
  const luminance = (rgb: RGB) =>
    0.2126 * linearChannel(rgb[0]) + 0.7152 * linearChannel(rgb[1]) + 0.0722 * linearChannel(rgb[2])
  const background = luminance(hexToRgb(hex))
  const dark = luminance([31, 41, 55])
  const whiteContrast = 1.05 / (background + 0.05)
  const darkContrast = (Math.max(background, dark) + 0.05) / (Math.min(background, dark) + 0.05)
  return whiteContrast > darkContrast ? '#FFFFFF' : '#1F2937'
}
