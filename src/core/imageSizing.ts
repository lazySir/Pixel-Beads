export interface ImageSize {
  width: number
  height: number
}

const MIN_SIZE = 8
const MAX_SIZE = 128
const ROUNDING_EPSILON = 1e-9

function validateSource(source: ImageSize): void {
  if (
    !Number.isFinite(source.width) ||
    !Number.isFinite(source.height) ||
    source.width <= 0 ||
    source.height <= 0
  ) {
    throw new RangeError('原图尺寸必须是有效的正数')
  }
}

export function recommendImageSize(
  source: ImageSize,
  preferred = 32,
  axis: 'width' | 'height' = 'width',
): ImageSize {
  validateSource(source)
  if (!Number.isFinite(preferred) || preferred <= 0) {
    throw new RangeError('建议尺寸必须是有效的正数')
  }

  const ratio = source.width / source.height
  if (ratio > MAX_SIZE / MIN_SIZE) return { width: MAX_SIZE, height: MIN_SIZE }
  if (ratio < MIN_SIZE / MAX_SIZE) return { width: MIN_SIZE, height: MAX_SIZE }

  // Constrain one shared scale so neither dimension needs independent clipping.
  const axisRatio = axis === 'width' ? ratio : 1 / ratio
  const minimum = Math.max(MIN_SIZE, MIN_SIZE * axisRatio)
  const maximum = Math.min(MAX_SIZE, MAX_SIZE * axisRatio)
  const size = Math.max(minimum, Math.min(maximum, preferred))
  const otherSize = size / axisRatio

  return axis === 'width'
    ? { width: Math.round(size), height: Math.round(otherSize) }
    : { width: Math.round(otherSize), height: Math.round(size) }
}

export function assessImageSize(
  source: ImageSize,
  target: ImageSize,
): {
  recommendation: ImageSize
  ratioMismatch: boolean
  distortionPercent: number
  cannotMatchRatio: boolean
  exceedsResolution: boolean
  limitedDetail: boolean
} {
  validateSource(source)
  if (
    ![target.width, target.height].every(
      (size) => Number.isInteger(size) && size >= MIN_SIZE && size <= MAX_SIZE,
    )
  ) {
    throw new RangeError('拼豆尺寸必须是 8–128 之间的整数')
  }

  const sourceRatio = source.width / source.height
  const targetRatio = target.width / target.height
  const cannotMatchRatio = sourceRatio < MIN_SIZE / MAX_SIZE || sourceRatio > MAX_SIZE / MIN_SIZE
  const distortionPercent =
    (1 - Math.min(sourceRatio, targetRatio) / Math.max(sourceRatio, targetRatio)) * 100
  const exceedsRounding =
    Math.abs(target.width - target.height * sourceRatio) > 0.5 + ROUNDING_EPSILON &&
    Math.abs(target.height - target.width / sourceRatio) > 0.5 + ROUNDING_EPSILON

  return {
    recommendation: recommendImageSize(source, target.width),
    ratioMismatch: cannotMatchRatio || exceedsRounding,
    distortionPercent,
    cannotMatchRatio,
    exceedsResolution: target.width > source.width || target.height > source.height,
    limitedDetail: Math.min(target.width, target.height) < 32,
  }
}
