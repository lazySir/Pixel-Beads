import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Project } from '../src/types'

async function exportProject(page: Page): Promise<Project> {
  await page.getByRole('button', { name: '导出图纸', exact: true }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: /项目文件 JSON/ }).click()
  const download = await pending
  const path = await download.path()
  expect(path).not.toBeNull()
  const project = JSON.parse(await readFile(path!, 'utf8')).project as Project
  await page.getByRole('button', { name: '关闭对话框', exact: true }).click()
  return project
}

async function setRange(locator: Locator, value: number): Promise<void> {
  const minimum = Number(await locator.getAttribute('min'))
  await locator.focus()
  await locator.press('Home')
  for (let step = minimum; step < value; step++) await locator.press('ArrowRight')
  await expect(locator).toHaveValue(String(value))
}

test('text creator makes editable letters with the chosen color and full palette', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '文字图案', exact: true }).click()
  await page.getByLabel('文字内容', { exact: true }).fill('')
  await expect(page.getByRole('button', { name: '创建文字图纸', exact: true })).toBeDisabled()
  await page.getByLabel('文字内容', { exact: true }).fill('HI\nBEADS')
  await page.getByLabel('文字图案宽度', { exact: true }).selectOption('48')
  await page.getByLabel('文字字形', { exact: true }).selectOption('monospace')
  await page.getByLabel('文字颜色', { exact: true }).selectOption('PB017')
  await expect(page.getByRole('img', { name: '文字图案预览', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '创建文字图纸', exact: true }).click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('HI BEADS')
  const count = Number((await page.getByTestId('bead-count').innerText()).replaceAll(',', ''))
  expect(count).toBeGreaterThan(0)
  const project = await exportProject(page)
  expect(project.width).toBe(48)
  expect(project.paletteId).toBe('studio-48')
  expect(project.palette).toHaveLength(48)
  expect(project.cells.filter(Boolean)).toHaveLength(count)
  expect(new Set(project.cells.filter(Boolean))).toEqual(new Set(['PB017']))
  expect(project.cells).toContain(null)
  await page.getByRole('button', { name: '全部颜色', exact: true }).click()
  await expect(page.getByRole('list', { name: '颜色清单' }).getByRole('listitem')).toHaveCount(48)
})

test('existing Studio artwork remaps to MARD without changing its occupied cells and can be undone', async ({
  page,
}) => {
  await page.goto('/')
  const before = await exportProject(page)
  expect(before.paletteId).toBe('studio-48')
  await page.getByLabel('转换色卡', { exact: true }).selectOption('mard-221')
  await page.getByRole('button', { name: '将当前图纸匹配到此色卡', exact: true }).click()
  await expect(page.getByTestId('bead-count')).toHaveText(
    before.cells.filter(Boolean).length.toLocaleString('en-US'),
  )
  const after = await exportProject(page)
  expect(after.paletteId).toBe('mard-221')
  expect(after.palette).toHaveLength(221)
  expect(after.cells.map(Boolean)).toEqual(before.cells.map(Boolean))
  expect(after.cells.filter(Boolean).every((id) => !id!.startsWith('PB'))).toBe(true)
  const targetIds = new Set(after.palette.map((color) => color.id))
  expect(after.cells.every((id) => id === null || targetIds.has(id))).toBe(true)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  const restored = await exportProject(page)
  expect(restored.paletteId).toBe('studio-48')
  expect(restored.cells).toEqual(before.cells)
})

test('isolated bead cleanup previews removals, keeps connected beads, and restores the artwork on undo', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '新建空白图纸', exact: true }).click()
  await page.getByLabel('正方形画布尺寸').selectOption('16')
  await page.getByRole('button', { name: '创建图纸', exact: true }).click()
  const canvas = page.getByTestId('bead-canvas')
  await canvas.focus()
  await page.keyboard.press('Space')
  for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(page.getByTestId('bead-count')).toHaveText('3')
  await page.getByRole('button', { name: '清理杂点', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/本次会移除/)).toContainText('1 颗孤立豆子')
  await expect(dialog.getByRole('img', { name: '清理杂点后的图纸预览', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '应用清理', exact: true }).click()
  await expect(page.getByTestId('bead-count')).toHaveText('2')
  const cleaned = await exportProject(page)
  expect(cleaned.cells[0]).toBeNull()
  expect(cleaned.cells[3]).not.toBeNull()
  expect(cleaned.cells[19]).toBe(cleaned.cells[3])
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.getByTestId('bead-count')).toHaveText('3')
  const restored = await exportProject(page)
  expect(restored.cells[0]).toBe(restored.cells[3])
})

test('image crop keeps the selected half and updates conversion aspect ratio', async ({ page }) => {
  await page.goto('/')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 16
    const context = canvas.getContext('2d')!
    context.fillStyle = '#FAF4C8'
    context.fillRect(0, 0, 16, 16)
    context.fillStyle = '#63F347'
    context.fillRect(16, 0, 16, 16)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page.getByLabel('上传图片', { exact: true }).setInputFiles({
    name: '裁切一半.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  const source = page.getByAltText('待转换的原图')
  await expect(source).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: '高度', exact: true })).toHaveValue('16')
  await page.getByRole('button', { name: '裁切图片，聚焦主体', exact: true }).click()
  await setRange(page.getByLabel('裁切左侧起点', { exact: true }), 50)
  await setRange(page.getByLabel('裁切选区宽度', { exact: true }), 50)
  await page.getByRole('button', { name: '应用裁切', exact: true }).click()
  await expect
    .poll(() =>
      source.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight]),
    )
    .toEqual([16, 16])
  await expect(page.getByRole('spinbutton', { name: '宽度', exact: true })).toHaveValue('32')
  await expect(page.getByRole('spinbutton', { name: '高度', exact: true })).toHaveValue('32')
  await page.getByLabel('转换色卡', { exact: true }).selectOption('mard-221')
  await page.getByRole('spinbutton', { name: '宽度', exact: true }).fill('8')
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('裁切一半')
  await expect(page.getByTestId('bead-count')).toHaveText('64')
  const project = await exportProject(page)
  expect(project).toMatchObject({ width: 8, height: 8 })
  expect(project.cells).toEqual(Array(64).fill('B2'))
})

test('text creation dialog and its controls fit a 390px mobile screen with the MARD palette', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: '素材与设置', exact: true }).click()
  await page.getByLabel('转换色卡', { exact: true }).selectOption('mard-221')
  await page.getByRole('button', { name: '文字图案', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await page.getByLabel('文字内容', { exact: true }).fill('你好')
  await page.getByLabel('文字图案宽度', { exact: true }).selectOption('96')
  await page.getByLabel('文字颜色', { exact: true }).selectOption('A1')
  const metrics = await dialog.evaluate((element) => ({
    width: element.clientWidth,
    scrollWidth: element.scrollWidth,
    left: element.getBoundingClientRect().left,
    right: element.getBoundingClientRect().right,
  }))
  expect(metrics.left).toBeGreaterThanOrEqual(0)
  expect(metrics.right).toBeLessThanOrEqual(390)
  expect(
    metrics.scrollWidth,
    'Dialog contents should not require horizontal scrolling.',
  ).toBeLessThanOrEqual(metrics.width + 1)
  await expect(page.getByLabel('文字颜色', { exact: true })).toBeInViewport()
  await page.getByRole('button', { name: '创建文字图纸', exact: true }).click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('你好')
  await expect(page.getByTestId('bead-canvas')).toBeVisible()
  await page.getByRole('button', { name: '配色与用量', exact: true }).click()
  await expect(page.getByTestId('bead-count')).not.toHaveText('0')
  await page.getByRole('button', { name: '全部颜色', exact: true }).click()
  await expect(page.getByRole('list', { name: '颜色清单' }).getByRole('listitem')).toHaveCount(221)
})
