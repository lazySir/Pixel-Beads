import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function uploadImage(page: Page, width: number, height: number, name = '比例测试.png') {
  const png = await page.evaluate(
    ({ width, height }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')!
      context.fillStyle = '#DD7744'
      context.fillRect(0, 0, width, height)
      return canvas.toDataURL('image/png').split(',')[1]
    },
    { width, height },
  )
  await page.getByLabel('上传图片', { exact: true }).setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  await expect(page.getByAltText('待转换的原图')).toBeVisible()
}

test('upload scales both dimensions at the board limit and keeps source ratio on presets', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '64 × 64', exact: true }).click()
  await uploadImage(page, 100, 400)
  await expect(page.getByRole('spinbutton', { name: '宽度', exact: true })).toHaveValue('32')
  await expect(page.getByRole('spinbutton', { name: '高度', exact: true })).toHaveValue('128')
  await expect(page.getByRole('status', { name: '尺寸可行性' })).toContainText('100 × 400')
  await uploadImage(page, 400, 200)
  await page.getByRole('button', { name: '48 × 24', exact: true }).click()
  await expect(page.getByRole('spinbutton', { name: '宽度', exact: true })).toHaveValue('48')
  await expect(page.getByRole('spinbutton', { name: '高度', exact: true })).toHaveValue('24')
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await expect(page.getByTestId('bead-canvas')).toHaveAccessibleName(/48乘24格/)
})

test('a mismatched board warns before conversion and can be corrected or explicitly used', async ({
  page,
}) => {
  await page.goto('/')
  await uploadImage(page, 400, 200)
  await page.getByRole('button', { name: '解除比例锁定', exact: true }).click()
  await page.getByRole('button', { name: '32 × 32', exact: true }).click()
  await expect(page.getByRole('status', { name: '尺寸可行性' })).toContainText('会拉伸')
  const originalName = await page.getByLabel('作品名称', { exact: true }).inputValue()
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '图片与画板比例不一致' })
  await expect(dialog).toBeVisible()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue(originalName)
  await dialog.getByRole('button', { name: /使用推荐尺寸/ }).click()
  await expect(dialog).not.toBeVisible()
  await expect(page.getByRole('spinbutton', { name: '高度', exact: true })).toHaveValue('16')
  await page.getByRole('spinbutton', { name: '高度', exact: true }).fill('32')
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await dialog.getByRole('button', { name: '仍按此尺寸生成', exact: true }).click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('比例测试')
  await expect(page.getByTestId('bead-canvas')).toHaveAccessibleName(/32乘32格/)
})

test('locking restores the source ratio and height edits respect both board bounds', async ({
  page,
}) => {
  await page.goto('/')
  await uploadImage(page, 800, 100)
  const width = page.getByRole('spinbutton', { name: '宽度', exact: true })
  const height = page.getByRole('spinbutton', { name: '高度', exact: true })
  await expect(width).toHaveValue('64')
  await expect(height).toHaveValue('8')
  await page.getByRole('button', { name: '解除比例锁定', exact: true }).click()
  await page.getByRole('button', { name: '32 × 32', exact: true }).click()
  await page.getByRole('button', { name: '锁定宽高比例', exact: true }).click()
  await expect(width).toHaveValue('64')
  await expect(height).toHaveValue('8')
  await height.fill('64')
  await height.press('Enter')
  await expect(width).toHaveValue('128')
  await expect(height).toHaveValue('16')
})

test('uploading the same pixels again restores ratio locking after a manual board choice', async ({
  page,
}) => {
  await page.goto('/')
  await uploadImage(page, 400, 200)
  await page.getByRole('button', { name: '解除比例锁定', exact: true }).click()
  await page.getByRole('button', { name: '32 × 32', exact: true }).click()
  await uploadImage(page, 400, 200, '相同图片.png')
  await expect(page.getByRole('button', { name: '解除比例锁定', exact: true })).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: '高度', exact: true })).toHaveValue('16')
  await page.getByRole('button', { name: '48 × 24', exact: true }).click()
  await expect(page.getByRole('spinbutton', { name: '高度', exact: true })).toHaveValue('24')
})

test('extreme aspect ratios require a warning and cropping re-evaluates feasibility', async ({
  page,
}) => {
  await page.goto('/')
  await uploadImage(page, 1000, 20)
  const advice = page.getByRole('status', { name: '尺寸可行性' })
  await expect(advice).toContainText('超出')
  await expect(page.getByRole('spinbutton', { name: '宽度', exact: true })).toHaveValue('128')
  await expect(page.getByRole('spinbutton', { name: '高度', exact: true })).toHaveValue('8')
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '先裁切图片', exact: true }).click()
  await page.getByLabel('裁切选区宽度').fill('2')
  await page.getByRole('button', { name: '应用裁切', exact: true }).click()
  await expect(advice).not.toContainText('超出')
  await expect(page.getByRole('spinbutton', { name: '高度', exact: true })).toHaveValue('128')
  await expect(advice).toContainText('放大不会增加细节')
})

for (const { width, theme } of [
  { width: 390, theme: 'light' },
  { width: 320, theme: 'dark' },
]) {
  test(`image advice and mismatch dialog remain readable and accessible at ${width}px in ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    if (theme === 'dark') await page.getByRole('button', { name: '切换深色模式' }).click()
    await page.getByRole('button', { name: '素材与设置', exact: true }).click()
    await uploadImage(page, 16, 8)
    const advice = page.getByRole('status', { name: '尺寸可行性' })
    await expect(advice).toContainText('放大不会增加细节')
    await expect(advice).toContainText('细节有限')
    await advice.scrollIntoViewIfNeeded()
    const adviceViolations = await new AxeBuilder({ page })
      .include('.source-panel')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    expect(adviceViolations.violations).toEqual([])
    await page
      .locator('.source-panel')
      .screenshot({ path: `test-results-image-sizing/advice-${width}-${theme}.png` })
    await expect(page.getByRole('button', { name: '生成拼豆图纸', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: '解除比例锁定', exact: true }).click()
    await page.getByRole('button', { name: '32 × 32', exact: true }).click()
    await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '图片与画板比例不一致' })
    await expect(dialog).toBeVisible()
    const violations = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(violations.violations).toEqual([])
    const bounds = await dialog.evaluate((el) => ({
      width: el.clientWidth,
      scrollWidth: el.scrollWidth,
    }))
    expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.width + 1)
    await dialog.screenshot({ path: `test-results-image-sizing/mismatch-${width}-${theme}.png` })
  })
}
