import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import type { Project } from '../src/types'

const palette = [
  { id: 'R', name: '红色', hex: '#FF0000' },
  { id: 'B', name: '蓝色', hex: '#0000FF' },
  { id: 'G', name: '绿色', hex: '#00FF00' },
]

async function loadPattern(
  page: Page,
  width = 8,
  height = 8,
  entries: [number, string][] = [],
): Promise<void> {
  const cells: (string | null)[] = Array(width * height).fill(null)
  for (const [index, color] of entries) cells[index] = color
  const project: Project = {
    id: 'editor-fixture',
    name: '画布工具测试',
    width,
    height,
    cells,
    palette,
    paletteId: 'custom',
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
    completed: [],
    beadSize: 5,
  }
  await page.goto('/')
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: 'editor.pixel-beads.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'pixel-beads', version: 1, project })),
  })
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('画布工具测试')
  await expect(page.getByTestId('bead-canvas')).toHaveAccessibleName(
    new RegExp(`拼豆画布，${width}乘${height}格`),
  )
}

async function snapshot(page: Page): Promise<Project> {
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  return page.evaluate(
    () => JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project as Project,
  )
}

async function selectColor(page: Page, id: string): Promise<void> {
  await page.getByRole('button', { name: '全部颜色', exact: true }).click()
  await page.getByRole('button', { name: new RegExp(`^选择颜色 ${id} `) }).click()
}

async function point(
  page: Page,
  x: number,
  y: number,
  width = 8,
  height = 8,
): Promise<{ x: number; y: number }> {
  const canvas = page.getByTestId('bead-canvas')
  await canvas.scrollIntoViewIfNeeded()
  const bounds = await canvas.boundingBox()
  expect(bounds).not.toBeNull()
  return {
    x: bounds!.x + ((x + 0.5) * bounds!.width) / width,
    y: bounds!.y + ((y + 0.5) * bounds!.height) / height,
  }
}

async function clickCell(page: Page, x: number, y: number): Promise<void> {
  const location = await point(page, x, y)
  await page.mouse.click(location.x, location.y)
}

async function stroke(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const start = await point(page, ...from),
    end = await point(page, ...to)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  // A single pointer move verifies interpolation rather than relying on many input events.
  await page.mouse.move(end.x, end.y)
  await page.mouse.up()
}

function painted(project: Project): [number, string][] {
  return project.cells.flatMap((color, index) =>
    color === null ? [] : [[index, color] as [number, string]],
  )
}

test('pencil interpolation, line, eraser, picker, and undo change the persisted cells correctly', async ({
  page,
}) => {
  await loadPattern(page)
  await selectColor(page, 'R')
  await stroke(page, [1, 1], [5, 1])
  expect(painted(await snapshot(page))).toEqual([
    [9, 'R'],
    [10, 'R'],
    [11, 'R'],
    [12, 'R'],
    [13, 'R'],
  ])
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  expect(painted(await snapshot(page))).toEqual([])
  await page.getByRole('button', { name: '重做', exact: true }).click()
  expect(painted(await snapshot(page))).toHaveLength(5)
  await page.getByRole('button', { name: '直线', exact: true }).click()
  await stroke(page, [1, 3], [5, 7])
  expect(painted(await snapshot(page))).toEqual([
    [9, 'R'],
    [10, 'R'],
    [11, 'R'],
    [12, 'R'],
    [13, 'R'],
    [25, 'R'],
    [34, 'R'],
    [43, 'R'],
    [52, 'R'],
    [61, 'R'],
  ])
  await page.getByRole('button', { name: '橡皮', exact: true }).click()
  await clickCell(page, 3, 1)
  expect((await snapshot(page)).cells[11]).toBeNull()
  await selectColor(page, 'B')
  await page.getByRole('button', { name: '吸色', exact: true }).click()
  await clickCell(page, 1, 1)
  await expect(page.getByRole('button', { name: '画笔', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await clickCell(page, 7, 0)
  const picked = await snapshot(page)
  expect(picked.cells[7]).toBe('R')
  expect(picked.cells).not.toContain('B')
  expect(painted(picked)).toHaveLength(10)
})

test('rectangle bounds contain flood fill while the exterior remains transparent', async ({
  page,
}) => {
  await loadPattern(page)
  await selectColor(page, 'R')
  await page.getByRole('button', { name: '矩形', exact: true }).click()
  await stroke(page, [1, 1], [5, 5])
  const outline = await snapshot(page)
  expect(painted(outline)).toHaveLength(16)
  expect(outline.cells[18]).toBeNull()
  await selectColor(page, 'B')
  await page.getByRole('button', { name: '填充', exact: true }).click()
  await clickCell(page, 2, 2)
  const filled = await snapshot(page)
  expect(filled.cells).toEqual([
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    'R',
    'R',
    'R',
    'R',
    'R',
    null,
    null,
    null,
    'R',
    'B',
    'B',
    'B',
    'R',
    null,
    null,
    null,
    'R',
    'B',
    'B',
    'B',
    'R',
    null,
    null,
    null,
    'R',
    'B',
    'B',
    'B',
    'R',
    null,
    null,
    null,
    'R',
    'R',
    'R',
    'R',
    'R',
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ])
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  expect((await snapshot(page)).cells).toEqual(outline.cells)
  await page.getByRole('button', { name: '重做', exact: true }).click()
  expect((await snapshot(page)).cells).toEqual(filled.cells)
})

test('three-cell brush mirrors its footprint across the board and can be undone in one step', async ({
  page,
}) => {
  await loadPattern(page)
  await selectColor(page, 'G')
  await page.getByLabel('笔触大小', { exact: true }).selectOption('3')
  await page.getByRole('button', { name: '对称绘制', exact: true }).click()
  await clickCell(page, 1, 2)
  expect(painted(await snapshot(page))).toEqual([
    [8, 'G'],
    [9, 'G'],
    [10, 'G'],
    [13, 'G'],
    [14, 'G'],
    [15, 'G'],
    [16, 'G'],
    [17, 'G'],
    [18, 'G'],
    [21, 'G'],
    [22, 'G'],
    [23, 'G'],
    [24, 'G'],
    [25, 'G'],
    [26, 'G'],
    [29, 'G'],
    [30, 'G'],
    [31, 'G'],
  ])
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  expect(painted(await snapshot(page))).toEqual([])
})

test('rectangular artwork rotates and flips with correct cell coordinates and reversible history', async ({
  page,
}) => {
  await loadPattern(page, 8, 10, [
    [17, 'R'],
    [70, 'B'],
  ])
  await page.getByRole('button', { name: '顺时针旋转', exact: true }).click()
  const rotated = await snapshot(page)
  expect([rotated.width, rotated.height]).toEqual([10, 8])
  expect(painted(rotated)).toEqual([
    [17, 'R'],
    [61, 'B'],
  ])
  await page.getByRole('button', { name: '水平翻转', exact: true }).click()
  expect(painted(await snapshot(page))).toEqual([
    [12, 'R'],
    [68, 'B'],
  ])
  await page.getByRole('button', { name: '垂直翻转', exact: true }).click()
  expect(painted(await snapshot(page))).toEqual([
    [18, 'B'],
    [62, 'R'],
  ])
  for (let step = 0; step < 3; step++)
    await page.getByRole('button', { name: '撤销', exact: true }).click()
  const restored = await snapshot(page)
  expect([restored.width, restored.height]).toEqual([8, 10])
  expect(painted(restored)).toEqual([
    [17, 'R'],
    [70, 'B'],
  ])
})

test('custom colors can paint and replace all source-color cells without changing other colors', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await loadPattern(page, 8, 8, [
    [0, 'R'],
    [1, 'R'],
    [2, 'B'],
  ])
  await page.getByRole('button', { name: /添加自定义颜色/ }).click()
  await page.getByLabel('颜色名称', { exact: true }).fill('专属珊瑚')
  await page.getByRole('button', { name: '添加到图纸色卡', exact: true }).click()
  const custom = (await snapshot(page)).palette.find((color) => color.name === '专属珊瑚')!
  expect(custom.hex.toLowerCase()).toBe('#e77d55')
  await clickCell(page, 2, 2)
  expect(errors).toEqual([])
  expect((await snapshot(page)).cells[18]).toBe(custom.id)
  await page.getByRole('button', { name: '替换颜色 R', exact: true }).click()
  await page.getByRole('combobox', { name: '替换为', exact: true }).selectOption(custom.id)
  await page.getByRole('button', { name: '替换全部同色豆子', exact: true }).click()
  expect(painted(await snapshot(page))).toEqual([
    [0, custom.id],
    [1, custom.id],
    [2, 'B'],
    [18, custom.id],
  ])
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  expect(painted(await snapshot(page))).toEqual([
    [0, 'R'],
    [1, 'R'],
    [2, 'B'],
    [18, custom.id],
  ])
})

test('PNG download contains actual colored pixels and print preview splits all four boards', async ({
  page,
}) => {
  await loadPattern(page, 32, 32, [
    [0, 'R'],
    [1023, 'B'],
  ])
  await page.getByRole('button', { name: '像素', exact: true }).click()
  await page.getByRole('button', { name: '导出图纸', exact: true }).click()
  const downloadPending = page.waitForEvent('download')
  await page.getByRole('button', { name: /高清 PNG 图片/ }).click()
  const download = await downloadPending
  expect(download.suggestedFilename()).toMatch(/\.png$/)
  const file = await download.path()
  expect(file).not.toBeNull()
  const buffer = await readFile(file!)
  expect([...buffer.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  expect([buffer.readUInt32BE(16), buffer.readUInt32BE(20)]).toEqual([1120, 1148])
  const samples = await page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    return [
      Array.from(context.getImageData(64, 92, 1, 1).data),
      Array.from(context.getImageData(1056, 1084, 1, 1).data),
    ]
  }, buffer.toString('base64'))
  expect(samples).toEqual([
    [255, 0, 0, 255],
    [0, 0, 255, 255],
  ])

  const popupPending = page.waitForEvent('popup')
  await page.getByRole('button', { name: /打印图纸 \/ PDF/ }).click()
  const popup = await popupPending
  await expect(
    popup.getByRole('heading', { name: '画布工具测试', exact: true }).first(),
  ).toBeVisible()
  await expect(popup.locator('section.board')).toHaveCount(4)
  expect(
    await popup
      .locator('section.board')
      .evaluateAll((boards) =>
        boards.map((board) => board.textContent?.match(/列 \d+–\d+ · 行 \d+–\d+/)?.[0]),
      ),
  ).toEqual([
    '列 1–29 · 行 1–29',
    '列 30–32 · 行 1–29',
    '列 1–29 · 行 30–32',
    '列 30–32 · 行 30–32',
  ])
  await expect(popup.locator('section.materials .material-table tbody tr')).toHaveCount(2)
  await expect(popup.locator('section.board').last()).toContainText('列 30–32 · 行 30–32')
  await expect(popup.locator('section.board svg rect[fill="#FF0000"]')).toHaveCount(1)
  await expect(popup.locator('section.board svg rect[fill="#0000FF"]')).toHaveCount(1)
  await popup.close()
})
