import type { BeadColor, ConvertOptions, Pattern } from '../types'
import { hexToRgb, labDistanceSquared, rgbToLab } from './color'
import type { Lab, RGB } from './color'

interface SourceImage {
  width: number
  height: number
  data: Uint8ClampedArray
}
interface PreparedColor {
  color: BeadColor
  rgb: RGB
  lab: Lab
}
type Sample = RGB | null
const clamp = (value: number, min = 0, max = 255) => Math.max(min, Math.min(max, value))

function validate(image: SourceImage, palette: BeadColor[], options: ConvertOptions): void {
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
    ![options.width, options.height].every(
      (value) => Number.isInteger(value) && value >= 1 && value <= 128,
    )
  ) {
    throw new Error('转换尺寸必须是 1–128 之间的整数')
  }
  if (palette.length === 0) throw new Error('请至少选择一种色卡颜色')
  if (
    ![
      options.maxColors,
      options.brightness,
      options.contrast,
      options.saturation,
      options.backgroundTolerance,
    ].every(Number.isFinite)
  ) {
    throw new Error('转换参数必须是有效数字')
  }
}

/** Area sampling for reduction, nearest-neighbor sampling for enlargement. */
function sampleImage(image: SourceImage, width: number, height: number): Sample[] {
  const samples: Sample[] = new Array(width * height)
  const scaleX = image.width / width,
    scaleY = image.height / height
  for (let y = 0; y < height; y++) {
    const top = scaleY > 1 ? y * scaleY : Math.floor((y + 0.5) * scaleY)
    const bottom = scaleY > 1 ? (y + 1) * scaleY : top + 1
    for (let x = 0; x < width; x++) {
      const left = scaleX > 1 ? x * scaleX : Math.floor((x + 0.5) * scaleX)
      const right = scaleX > 1 ? (x + 1) * scaleX : left + 1
      let red = 0,
        green = 0,
        blue = 0,
        alphaWeight = 0
      for (let sy = Math.floor(top); sy < Math.ceil(bottom) && sy < image.height; sy++) {
        const yWeight = Math.min(sy + 1, bottom) - Math.max(sy, top)
        for (let sx = Math.floor(left); sx < Math.ceil(right) && sx < image.width; sx++) {
          const index = (sy * image.width + sx) * 4
          const weight =
            (yWeight * (Math.min(sx + 1, right) - Math.max(sx, left)) * image.data[index + 3]) / 255
          alphaWeight += weight
          red += image.data[index] * weight
          green += image.data[index + 1] * weight
          blue += image.data[index + 2] * weight
        }
      }
      const coverage = alphaWeight / ((right - left) * (bottom - top))
      samples[y * width + x] =
        coverage < 0.125 ? null : [red / alphaWeight, green / alphaWeight, blue / alphaWeight]
    }
  }
  return samples
}

function removeEdgeBackground(
  samples: Sample[],
  width: number,
  height: number,
  tolerance: number,
): void {
  const boundary = new Set<number>()
  for (let x = 0; x < width; x++) {
    boundary.add(x)
    boundary.add((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    boundary.add(y * width)
    boundary.add(y * width + width - 1)
  }
  const clusters = new Map<number, { count: number; rgb: RGB; samples: RGB[] }>()
  let transparent = 0
  for (const index of boundary) {
    const rgb = samples[index]
    if (!rgb) {
      transparent++
      continue
    }
    const key =
      (Math.floor(rgb[0] / 16) << 8) | (Math.floor(rgb[1] / 16) << 4) | Math.floor(rgb[2] / 16)
    const group = clusters.get(key) ?? { count: 0, rgb: [0, 0, 0], samples: [] }
    group.count++
    for (let channel = 0; channel < 3; channel++) group.rgb[channel] += rgb[channel]
    group.samples.push(rgb)
    clusters.set(key, group)
  }
  // A mostly transparent boundary already defines the silhouette.
  if (transparent > boundary.size / 2 || clusters.size === 0) return
  const background = [...clusters.values()].sort((a, b) => b.count - a.count)[0]
  const average = background.rgb.map((value) => value / background.count) as RGB
  const distanceFromAverage = (color: RGB) =>
    (color[0] - average[0]) ** 2 + (color[1] - average[1]) ** 2 + (color[2] - average[2]) ** 2
  // Use an observed color, so zero tolerance can still remove an exact match.
  const rgb = background.samples.reduce((best, sample) =>
    distanceFromAverage(sample) < distanceFromAverage(best) ? sample : best,
  )
  const threshold = ((clamp(tolerance, 0, 100) / 100) * 255) ** 2 * 3
  const queue: number[] = []
  const visited = new Uint8Array(samples.length)
  const visit = (index: number) => {
    if (visited[index]) return
    visited[index] = 1
    const sample = samples[index]
    if (
      !sample ||
      (sample[0] - rgb[0]) ** 2 + (sample[1] - rgb[1]) ** 2 + (sample[2] - rgb[2]) ** 2 <= threshold
    ) {
      samples[index] = null
      queue.push(index)
    }
  }
  for (const index of boundary) visit(index)
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const index = queue[cursor],
      x = index % width
    if (x > 0) visit(index - 1)
    if (x < width - 1) visit(index + 1)
    if (index >= width) visit(index - width)
    if (index + width < samples.length) visit(index + width)
  }
}

function adjust(sample: RGB, options: ConvertOptions): RGB {
  const brightness = clamp(options.brightness, -100, 100) * 2.55
  const contrast = (1 + clamp(options.contrast, -100, 100) / 100) ** 2
  const saturation = 1 + clamp(options.saturation, -100, 100) / 100
  const adjusted = sample.map((value) =>
    clamp((value - 127.5) * contrast + 127.5 + brightness),
  ) as RGB
  const gray = 0.2126 * adjusted[0] + 0.7152 * adjusted[1] + 0.0722 * adjusted[2]
  return adjusted.map((value) => clamp(gray + (value - gray) * saturation)) as RGB
}

function closest(lab: Lab, palette: PreparedColor[]): number {
  let nearest = 0,
    distance = Infinity
  for (let index = 0; index < palette.length; index++) {
    const candidate = labDistanceSquared(lab, palette[index].lab)
    if (candidate < distance) {
      nearest = index
      distance = candidate
    }
  }
  return nearest
}

/** Merge nearby histogram colors with a frequency-weighted perceptual cost. */
function reducePalette(
  samples: Sample[],
  palette: PreparedColor[],
  limit: number,
): PreparedColor[] {
  if (limit >= palette.length) return palette
  const histogram = new Map<number, number>()
  for (const sample of samples) {
    if (sample) {
      const index = closest(rgbToLab(sample), palette)
      histogram.set(index, (histogram.get(index) ?? 0) + 1)
    }
  }
  const groups = [...histogram.entries()].map(([index, count]) => ({ index, count }))
  if (groups.length === 0) return palette.slice(0, limit)
  while (groups.length > limit) {
    let mergeA = 0,
      mergeB = 1,
      cost = Infinity
    for (let a = 0; a < groups.length; a++) {
      for (let b = a + 1; b < groups.length; b++) {
        const first = groups[a],
          second = groups[b]
        const candidate =
          (labDistanceSquared(palette[first.index].lab, palette[second.index].lab) *
            first.count *
            second.count) /
          (first.count + second.count)
        if (candidate < cost) {
          cost = candidate
          mergeA = a
          mergeB = b
        }
      }
    }
    const first = groups[mergeA],
      second = groups[mergeB]
    if (second.count > first.count) first.index = second.index
    first.count += second.count
    groups.splice(mergeB, 1)
  }
  return groups.sort((a, b) => b.count - a.count).map((group) => palette[group.index])
}

export function convertImageData(
  image: SourceImage,
  palette: BeadColor[],
  options: ConvertOptions,
): Pattern {
  validate(image, palette, options)
  const { width, height } = options
  const samples = sampleImage(image, width, height)
  if (options.removeBackground)
    removeEdgeBackground(samples, width, height, options.backgroundTolerance)
  for (let index = 0; index < samples.length; index++) {
    const sample = samples[index]
    if (sample) samples[index] = adjust(sample, options)
  }
  const prepared = palette.map((color) => {
    const rgb = hexToRgb(color.hex)
    return { color, rgb, lab: rgbToLab(rgb) }
  })
  const selected = reducePalette(
    samples,
    prepared,
    clamp(Math.floor(options.maxColors), 1, palette.length),
  )
  const cells: Pattern['cells'] = new Array(width * height).fill(null)
  const errors = options.dithering ? new Float64Array(width * height * 3) : null
  const diffuse = (x: number, y: number, error: RGB, weight: number) => {
    if (!errors || x < 0 || x >= width || y >= height || !samples[y * width + x]) return
    const index = (y * width + x) * 3
    for (let channel = 0; channel < 3; channel++) errors[index + channel] += error[channel] * weight
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x,
        sample = samples[index]
      if (!sample) continue
      const rgb: RGB = errors
        ? [
            clamp(sample[0] + errors[index * 3]),
            clamp(sample[1] + errors[index * 3 + 1]),
            clamp(sample[2] + errors[index * 3 + 2]),
          ]
        : sample
      const matched = selected[closest(rgbToLab(rgb), selected)]
      cells[index] = matched.color.id
      if (errors) {
        const error: RGB = [
          rgb[0] - matched.rgb[0],
          rgb[1] - matched.rgb[1],
          rgb[2] - matched.rgb[2],
        ]
        diffuse(x + 1, y, error, 7 / 16)
        diffuse(x - 1, y + 1, error, 3 / 16)
        diffuse(x, y + 1, error, 5 / 16)
        diffuse(x + 1, y + 1, error, 1 / 16)
      }
    }
  }
  return { width, height, cells, palette: palette.slice() }
}
