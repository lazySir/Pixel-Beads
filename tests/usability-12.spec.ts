import { expect, test, type Page } from '@playwright/test'
import type { Project } from '../src/types'

async function savedProject(page: Page): Promise<Project> {
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  return page.evaluate(() => JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project)
}

test('text with more than four lines is preserved and rejected instead of silently losing letters', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '文字图案', exact: true }).click()
  const text = page.getByLabel('文字内容', { exact: true })
  const create = page.getByRole('button', { name: '创建文字图纸', exact: true })
  await text.fill('A\nB\nC\nD\nE')
  await expect(text).toHaveValue('A\nB\nC\nD\nE')
  await expect(text).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('alert')).toContainText('最多 4 行')
  await expect(create).toBeDisabled()
  await text.fill('A\nB\nC\nE')
  await expect(text).not.toHaveAttribute('aria-invalid', 'true')
  await expect(create).toBeEnabled()
  await create.click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('A B C E')
  const project = await savedProject(page)
  expect(project.cells.some(Boolean)).toBe(true)
})

test('changing the project or palette clears the old color search while keeping the color-list tab', async ({
  page,
}) => {
  await page.goto('/')
  const query = page.getByLabel('搜索颜色', { exact: true })
  const colors = page.getByRole('list', { name: '颜色清单' }).getByRole('listitem')
  await page.getByRole('button', { name: '全部颜色', exact: true }).click()
  await query.fill('PB001')
  await expect(colors).toHaveCount(1)
  await page.getByTestId('bead-canvas').focus()
  await page.keyboard.press('Space')
  await expect(query).toHaveValue('PB001')
  await page.getByTitle('使用奶油小兔模板').click()
  await expect(query).toHaveValue('')
  await expect(colors).toHaveCount((await savedProject(page)).palette.length)
  await query.fill('PB001')
  await page.getByLabel('转换色卡', { exact: true }).selectOption('mard-221')
  await page.getByRole('button', { name: '将当前图纸匹配到此色卡', exact: true }).click()
  await expect(query).toHaveValue('')
  await expect(colors).toHaveCount(221)
})

test('palette legend numbers stay stable across used colors, all colors, and searching', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '新建空白图纸', exact: true }).click()
  await page.getByLabel('正方形画布尺寸').selectOption('16')
  await page.getByRole('button', { name: '创建图纸', exact: true }).click()
  await page.getByRole('button', { name: '全部颜色', exact: true }).click()
  const red = page.getByRole('button', { name: /^选择颜色 PB017 番茄红/ })
  await expect(red.locator('.symbol-badge')).toHaveText('图例 17')
  await expect(red.locator('.symbol-badge')).toHaveAttribute('aria-hidden', 'true')
  await expect(red).toHaveAttribute('aria-description', /图例 17/)
  await red.click()
  await page.getByTestId('bead-canvas').focus()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: /^图纸用色/ }).click()
  await expect(page.getByRole('list', { name: '颜色清单' }).getByRole('listitem')).toHaveCount(1)
  await expect(red.locator('.symbol-badge')).toHaveText('图例 17')
  await page.getByRole('button', { name: '全部颜色', exact: true }).click()
  await page.getByLabel('搜索颜色', { exact: true }).fill('PB017')
  await expect(red.locator('.symbol-badge')).toHaveText('图例 17')
  await expect(red).not.toHaveAccessibleName(/图例/)
})

test('an imported drawing can apply a new grid size on mobile and undo without losing its colors', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const original: Project = {
    id: 'resize-usability',
    name: '调整导入图纸',
    width: 8,
    height: 8,
    cells: Array.from({ length: 64 }, (_, index) =>
      index === 0 ? 'R' : index === 63 ? 'B' : null,
    ),
    palette: [
      { id: 'R', name: '红色', hex: '#FF0000' },
      { id: 'B', name: '蓝色', hex: '#0000FF' },
    ],
    paletteId: 'custom',
    completed: [0],
    beadSize: 5,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  }
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: 'resize.pixel-beads.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'pixel-beads', version: 1, project: original })),
  })
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue(original.name)
  await page.getByRole('button', { name: '素材与设置', exact: true }).click()
  const resize = page.getByRole('button', { name: '调整当前图纸尺寸', exact: true })
  await expect(resize).toHaveCount(0)
  await page.getByRole('spinbutton', { name: '宽度', exact: true }).fill('16')
  await page.getByRole('spinbutton', { name: '宽度', exact: true }).blur()
  await expect(page.getByText(/当前图纸：8 × 8 格/)).toBeVisible()
  await expect(page.getByText(/最近邻缩放.*不增加细节/)).toBeVisible()
  await expect(resize).toBeEnabled()
  await resize.click()
  await page.getByRole('button', { name: '创作画布', exact: true }).click()
  await expect(page.getByTestId('bead-canvas')).toHaveAccessibleName(/16乘16格/)
  const resized = await savedProject(page)
  expect(resized.cells.filter(Boolean)).toHaveLength(8)
  expect(resized.palette).toEqual(original.palette)
  expect(resized.completed).toEqual([])
  await page.getByRole('button', { name: '素材与设置', exact: true }).click()
  await expect(resize).toHaveCount(0)
  await page.getByRole('button', { name: '创作画布', exact: true }).click()
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  const restored = await savedProject(page)
  expect(restored.cells).toEqual(original.cells)
  expect(restored.completed).toEqual(original.completed)
})

test('with an uploaded photo the size controls clearly apply to image generation', async ({
  page,
}) => {
  await page.goto('/')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 16
    const context = canvas.getContext('2d')!
    context.fillStyle = '#FF0000'
    context.fillRect(0, 0, 16, 16)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page.getByLabel('上传图片', { exact: true }).setInputFiles({
    name: '照片.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  await expect(page.getByAltText('待转换的原图')).toBeVisible()
  await page.getByRole('button', { name: '64 × 64', exact: true }).click()
  await expect(page.getByRole('heading', { name: '图片生成尺寸', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '调整当前图纸尺寸', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '生成拼豆图纸', exact: true })).toBeEnabled()
  await expect(page.getByTestId('bead-canvas')).toHaveAccessibleName(/32乘32格/)
})
