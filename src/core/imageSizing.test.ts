import { describe, expect, it } from 'vitest'
import { assessImageSize, recommendImageSize } from './imageSizing'

describe('image size recommendations', () => {
  it.each([
    { source: { width: 400, height: 300 }, expected: { width: 32, height: 24 } },
    { source: { width: 300, height: 400 }, expected: { width: 32, height: 43 } },
    { source: { width: 400, height: 400 }, expected: { width: 32, height: 32 } },
  ])('keeps the image shape at the default width for $source', ({ source, expected }) => {
    expect(recommendImageSize(source)).toEqual(expected)
  })

  it.each([
    { source: { width: 400, height: 800 }, preferred: 100, expected: { width: 64, height: 128 } },
    { source: { width: 800, height: 100 }, preferred: 32, expected: { width: 64, height: 8 } },
    { source: { width: 400, height: 300 }, preferred: 500, expected: { width: 128, height: 96 } },
    { source: { width: 400, height: 300 }, preferred: 1, expected: { width: 11, height: 8 } },
  ])(
    'scales both dimensions when a board limit is reached for $source',
    ({ source, preferred, expected }) => {
      expect(recommendImageSize(source, preferred)).toEqual(expected)
    },
  )

  it.each([
    { source: { width: 400, height: 300 }, preferred: 30, expected: { width: 40, height: 30 } },
    { source: { width: 800, height: 400 }, preferred: 100, expected: { width: 128, height: 64 } },
    { source: { width: 100, height: 800 }, preferred: 32, expected: { width: 8, height: 64 } },
  ])('supports height as the edited dimension for $source', ({ source, preferred, expected }) => {
    expect(recommendImageSize(source, preferred, 'height')).toEqual(expected)
  })

  it.each([
    { source: { width: 20000, height: 100 }, expected: { width: 128, height: 8 } },
    { source: { width: 100, height: 20000 }, expected: { width: 8, height: 128 } },
    {
      source: { width: Number.MAX_VALUE, height: Number.MIN_VALUE },
      expected: { width: 128, height: 8 },
    },
  ])('uses the closest legal board for an impossible image shape', ({ source, expected }) => {
    expect(recommendImageSize(source)).toEqual(expected)
  })

  it('rounds fractional preferred sizes to whole beads', () => {
    expect(recommendImageSize({ width: 400, height: 300 }, 31.6)).toEqual({
      width: 32,
      height: 24,
    })
  })

  it.each([0, -1, NaN, Infinity])('rejects invalid source dimensions: %s', (dimension) => {
    expect(() => recommendImageSize({ width: dimension, height: 100 })).toThrow()
    expect(() => recommendImageSize({ width: 100, height: dimension })).toThrow()
  })

  it.each([0, -1, NaN, Infinity])('rejects an invalid preferred size: %s', (preferred) => {
    expect(() => recommendImageSize({ width: 400, height: 300 }, preferred)).toThrow()
  })
})

describe('image size assessment', () => {
  it('recommends an undistorted size at the current board width', () => {
    expect(assessImageSize({ width: 400, height: 300 }, { width: 64, height: 48 })).toEqual({
      recommendation: { width: 64, height: 48 },
      ratioMismatch: false,
      distortionPercent: 0,
      cannotMatchRatio: false,
      exceedsResolution: false,
      limitedDetail: false,
    })
  })

  it('warns when a square board visibly distorts a landscape photo', () => {
    const assessment = assessImageSize({ width: 400, height: 300 }, { width: 32, height: 32 })
    expect(assessment.ratioMismatch).toBe(true)
    expect(assessment.distortionPercent).toBeCloseTo(25)
    expect(assessment.recommendation).toEqual({ width: 32, height: 24 })
  })

  it('allows integer-grid rounding even when the percentage difference exceeds three percent', () => {
    const assessment = assessImageSize({ width: 320, height: 340 }, { width: 8, height: 9 })
    expect(assessment.distortionPercent).toBeGreaterThan(3)
    expect(assessment.ratioMismatch).toBe(false)
  })

  it('warns about a small percentage difference when it exceeds grid rounding', () => {
    expect(
      assessImageSize({ width: 100, height: 100 }, { width: 100, height: 98 }).ratioMismatch,
    ).toBe(true)
  })

  it.each([
    { width: 1600, height: 100 },
    { width: 100, height: 1600 },
  ])('recognizes the widest and tallest supported image ratios', (source) => {
    const assessment = assessImageSize(source, recommendImageSize(source))
    expect(assessment.cannotMatchRatio).toBe(false)
    expect(assessment.ratioMismatch).toBe(false)
  })

  it('warns when the image ratio cannot fit even if distortion is below three percent', () => {
    const assessment = assessImageSize({ width: 1601, height: 100 }, { width: 128, height: 8 })
    expect(assessment.cannotMatchRatio).toBe(true)
    expect(assessment.ratioMismatch).toBe(true)
    expect(assessment.distortionPercent).toBeLessThan(3)
  })

  it.each([
    { width: 16, height: 64 },
    { width: 64, height: 16 },
  ])('warns if either board dimension exceeds the available pixels', (source) => {
    expect(assessImageSize(source, { width: 32, height: 32 }).exceedsResolution).toBe(true)
  })

  it('does not warn about enlarging at the exact source resolution', () => {
    expect(
      assessImageSize({ width: 32, height: 32 }, { width: 32, height: 32 }).exceedsResolution,
    ).toBe(false)
  })

  it.each([
    { width: 31, height: 64 },
    { width: 64, height: 31 },
  ])('flags limited detail when either board dimension is smaller than 32', (target) => {
    expect(assessImageSize({ width: 400, height: 300 }, target).limitedDetail).toBe(true)
  })

  it.each([0, 7, 129, 32.5, NaN, Infinity])(
    'rejects an invalid target dimension: %s',
    (dimension) => {
      const source = { width: 400, height: 300 }
      expect(() => assessImageSize(source, { width: dimension, height: 32 })).toThrow()
      expect(() => assessImageSize(source, { width: 32, height: dimension })).toThrow()
    },
  )

  it('rejects invalid source dimensions during assessment', () => {
    expect(() => assessImageSize({ width: 0, height: 300 }, { width: 32, height: 32 })).toThrow()
  })
})
