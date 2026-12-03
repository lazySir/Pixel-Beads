import { expect, test } from '@playwright/test'

test('applying a crop invalidates a previously selected image that is still decoding', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const NativeImage = window.Image
    const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!
    const gate = { delayNext: false, decoded: false, release: () => {} }
    Object.assign(window, { imageDecodeGate: gate })
    window.Image = function () {
      const image = new NativeImage()
      Object.defineProperty(image, 'src', {
        configurable: true,
        get: () => descriptor.get!.call(image),
        set: (value: string) => {
          if (gate.delayNext && value.startsWith('blob:')) {
            gate.delayNext = false
            image.addEventListener(
              'load',
              () => {
                gate.decoded = true
              },
              { once: true },
            )
            gate.release = () => descriptor.set!.call(image, value)
          } else descriptor.set!.call(image, value)
        },
      })
      return image
    } as unknown as typeof Image
  })
  await page.goto('/')
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 100
    canvas.height = 100
    const context = canvas.getContext('2d')!
    context.fillStyle = '#DD7744'
    context.fillRect(0, 0, 100, 100)
    return canvas.toDataURL().split(',')[1]
  })
  const file = (name: string) => ({
    name,
    mimeType: 'image/png',
    buffer: Buffer.from(base64, 'base64'),
  })
  await page.getByLabel('上传图片', { exact: true }).setInputFiles(file('原图.png'))
  const preview = page.getByAltText('待转换的原图')
  await expect(preview).toHaveJSProperty('naturalWidth', 100)
  await page.evaluate(() => {
    ;(window as unknown as { imageDecodeGate: { delayNext: boolean } }).imageDecodeGate.delayNext =
      true
  })
  await page.getByLabel('上传图片', { exact: true }).setInputFiles(file('迟到的图片.png'))
  await page.getByRole('button', { name: '裁切图片，聚焦主体', exact: true }).click()
  await page.getByLabel('裁切选区宽度').fill('50')
  await page.getByRole('button', { name: '应用裁切', exact: true }).click()
  await expect(preview).toHaveJSProperty('naturalWidth', 50)
  await page.evaluate(() => {
    ;(window as unknown as { imageDecodeGate: { release: () => void } }).imageDecodeGate.release()
  })
  await page.waitForFunction(
    () => (window as unknown as { imageDecodeGate: { decoded: boolean } }).imageDecodeGate.decoded,
  )
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await expect(preview).toHaveJSProperty('naturalWidth', 50)
  await expect(preview).toHaveJSProperty('naturalHeight', 100)
  await expect(page.locator('.toast')).toContainText('裁切完成')
})
