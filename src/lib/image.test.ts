import { describe, expect, it } from 'vitest'
import { imageToData, loadImageFile } from './image'

describe('local image validation', () => {
  it('rejects image files larger than 20 MB before decoding them', async () => {
    const oversized = new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'huge.png', {
      type: 'image/png',
    })
    await expect(loadImageFile(oversized)).rejects.toThrow(/20MB/)
  })

  it('rejects unsupported image formats and empty files', async () => {
    await expect(
      loadImageFile(new File(['<svg/>'], 'vector.svg', { type: 'image/svg+xml' })),
    ).rejects.toThrow(/PNG/)
    await expect(loadImageFile(new File([], 'empty.png', { type: 'image/png' }))).rejects.toThrow(
      /空/,
    )
  })

  it('refuses undecoded and oversized dimensions before allocating a canvas', () => {
    expect(() => imageToData({ naturalWidth: 0, naturalHeight: 0 } as HTMLImageElement)).toThrow(
      /尺寸/,
    )
    expect(() =>
      imageToData({ naturalWidth: 10_000, naturalHeight: 10_000 } as HTMLImageElement),
    ).toThrow(/尺寸/)
    expect(() =>
      imageToData({ naturalWidth: 8192, naturalHeight: 8192 } as HTMLImageElement),
    ).toThrow(/尺寸/)
  })

  it('rejects nonfinite or oversized processing bounds', () => {
    const image = { naturalWidth: 100, naturalHeight: 100 } as HTMLImageElement
    expect(() => imageToData(image, Number.NaN)).toThrow(/尺寸/)
    expect(() => imageToData(image, 0)).toThrow(/尺寸/)
    expect(() => imageToData(image, 100_000)).toThrow(/尺寸/)
  })
})
