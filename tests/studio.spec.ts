import { test, expect } from '@playwright/test'

test('create, draw, undo, save, restore, and download a portable project', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '让灵感，一颗颗成真。' })).toBeVisible()
  await page.getByRole('button', { name: '新建空白图纸' }).click()
  await page.getByRole('button', { name: '创建图纸', exact: true }).click()
  const canvas = page.getByTestId('bead-canvas')
  await canvas.click({ position: { x: 100, y: 100 } })
  await expect(page.getByTestId('bead-count')).toHaveText('1')
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.getByTestId('bead-count')).toHaveText('0')
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(page.getByTestId('bead-count')).toHaveText('1')
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await page.reload()
  await expect(page.getByTestId('bead-count')).toHaveText('1')
  await page.getByRole('button', { name: '导出图纸', exact: true }).click()
  const download = page.waitForEvent('download')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /项目文件 JSON/ })
    .click()
  expect((await download).suggestedFilename()).toMatch(/\.json$/)
})

test('reopening the active project keeps edits made after its last gallery save', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  const before = await page.getByTestId('bead-count').innerText()
  await page.getByTestId('bead-canvas').click({ position: { x: 3, y: 3 } })
  await expect(page.getByTestId('bead-count')).toHaveText(String(Number(before) + 1))
  await page.getByRole('button', { name: '我的作品', exact: true }).click()
  await page.getByRole('button', { name: '打开', exact: true }).first().click()
  await expect(page.getByTestId('bead-count')).toHaveText(String(Number(before) + 1))
})

test('editing one cell preserves completion of unchanged beads', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /开始拼豆/ }).click()
  await page.getByRole('button', { name: '标记PB001全部完成' }).click()
  const text = await page.locator('.craft-progress strong').innerText()
  const count = text.match(/已完成 (\d+)/)![1]
  expect(Number(count)).toBeGreaterThan(0)
  await page.getByRole('button', { name: /返回编辑/ }).click()
  await page.getByTestId('bead-canvas').click({ position: { x: 3, y: 3 } })
  await page.getByRole('button', { name: /开始拼豆/ }).click()
  await expect(page.locator('.craft-progress strong')).toContainText(`已完成 ${count} /`)
})
