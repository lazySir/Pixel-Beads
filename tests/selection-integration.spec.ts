import { test, expect, type Page } from '@playwright/test'

async function fixture(page: Page) {
  await page.goto('/')
  const cells: (string | null)[] = Array(64).fill(null)
  cells[0] = cells[9] = 'R'
  cells[63] = 'B'
  const project = {
    id: 'selection-app',
    name: '选区集成',
    width: 8,
    height: 8,
    cells,
    palette: [
      { id: 'R', name: '红', hex: '#ff0000' },
      { id: 'B', name: '蓝', hex: '#0000ff' },
    ],
    paletteId: 'custom',
    completed: [0, 63],
    beadSize: 5,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  }
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: 'selection.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('选区集成')
  await page.getByRole('button', { name: '矩形选区', exact: true }).click()
  const c = page.getByTestId('bead-canvas')
  await c.scrollIntoViewIfNeeded()
  await expect(c).toBeInViewport({ ratio: 1 })
  const b = (await c.boundingBox())!
  await page.mouse.move(b.x + (b.width * 1.5) / 8, b.y + (b.height * 1.5) / 8)
  await page.mouse.down()
  await page.mouse.move(b.x + (b.width * 0.5) / 8, b.y + (b.height * 0.5) / 8)
  await page.mouse.up()
  await expect(page.getByTestId('selection-status')).toContainText('2 × 2')
}
async function state(page: Page) {
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  return page.evaluate(() => JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project)
}

test('selection copy previews transparently, confirms once and undoes without losing existing progress', async ({
  page,
}) => {
  await fixture(page)
  const before = await state(page)
  await page.getByRole('button', { name: '复制选区', exact: true }).click()
  await page.getByRole('button', { name: '粘贴选区', exact: true }).click()
  await page.getByLabel('粘贴起始列', { exact: true }).fill('3')
  await page.getByLabel('粘贴起始行', { exact: true }).fill('3')
  await page.getByLabel('粘贴起始行', { exact: true }).blur()
  expect((await state(page)).cells).toEqual(before.cells)
  await page.getByRole('button', { name: '确认粘贴', exact: true }).click()
  const after = await state(page)
  expect(after.cells[18]).toBe('R')
  expect(after.cells[27]).toBe('R')
  expect(after.completed).toEqual([0, 63])
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  expect((await state(page)).cells).toEqual(before.cells)
})

test('cut can be undone and cancelling a paste leaves pixels unchanged', async ({ page }) => {
  await fixture(page)
  const before = await state(page)
  await page.getByRole('button', { name: '剪切选区', exact: true }).click()
  const cut = await state(page)
  expect(cut.cells[0]).toBeNull()
  expect(cut.cells[9]).toBeNull()
  expect(cut.completed).toEqual([63])
  await page.getByRole('button', { name: '粘贴选区', exact: true }).click()
  await page.getByRole('button', { name: '取消粘贴', exact: true }).click()
  expect((await state(page)).cells).toEqual(cut.cells)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  expect((await state(page)).cells).toEqual(before.cells)
})
