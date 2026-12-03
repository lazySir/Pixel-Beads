import { expect, test, type Page } from '@playwright/test'
import type { Project } from '../src/types'

async function loadCraftPattern(
  page: Page,
  entries: Record<number, string>,
  completed: number[] = [],
) {
  const project: Project = {
    id: 'craft-navigation',
    name: '逐板跟拼测试',
    width: 30,
    height: 30,
    cells: Array.from({ length: 900 }, (_, index) => entries[index] ?? null),
    palette: [
      { id: 'R', name: '红色', hex: '#FF0000' },
      { id: 'B', name: '蓝色', hex: '#0000FF' },
    ],
    paletteId: 'custom',
    beadSize: 5,
    completed,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  }
  await page.goto('/')
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: 'craft.pixel-beads.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'pixel-beads', version: 1, project })),
  })
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('逐板跟拼测试')
  await page.getByRole('button', { name: '开始拼豆', exact: true }).click()
}

async function completed(page: Page) {
  return page.evaluate<number[]>(
    () => JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project.completed,
  )
}

async function expectLocation(page: Page, row: number, column: number) {
  await expect(page.getByTestId('bead-canvas')).toHaveAccessibleName(
    new RegExp(`当前第${row}行第${column}列`),
  )
}

test('board navigation wraps through unfinished focused cells and row marking is undoable and saved', async ({
  page,
}) => {
  await loadCraftPattern(
    page,
    { 0: 'R', 1: 'B', 2: 'R', 29: 'R', 30: 'R', 870: 'B', 899: 'R' },
    [0],
  )
  const nav = page.getByRole('region', { name: '跟拼导航' })
  await page.getByRole('button', { name: /^选择颜色 R / }).click()
  await expect(nav).toContainText('本板 R：1 / 3 颗已完成')
  await nav.getByRole('button', { name: '下一颗未完成', exact: true }).click()
  await expectLocation(page, 1, 3)
  await nav.getByRole('button', { name: '下一颗未完成', exact: true }).click()
  await expectLocation(page, 2, 1)
  await nav.getByRole('button', { name: '下一颗未完成', exact: true }).click()
  await expectLocation(page, 1, 3)
  await nav.getByRole('button', { name: '上一颗未完成', exact: true }).click()
  await expectLocation(page, 2, 1)

  await nav.getByLabel('当前板内行', { exact: true }).selectOption('0')
  await expectLocation(page, 1, 3)
  await nav.getByRole('button', { name: '标记本行 1 颗完成', exact: true }).click()
  await expect.poll(() => completed(page)).toEqual([0, 2])
  await expect(nav.getByRole('button', { name: '本行没有待完成的豆子' })).toBeDisabled()
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect.poll(() => completed(page)).toEqual([0])
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect.poll(() => completed(page)).toEqual([0, 2])

  await nav.getByLabel('当前底板', { exact: true }).selectOption('1')
  await expectLocation(page, 1, 30)
  await nav.getByRole('button', { name: '标记本行 1 颗完成', exact: true }).click()
  await expect.poll(() => completed(page)).toEqual([0, 2, 29])
  await nav.getByLabel('当前底板', { exact: true }).selectOption('3')
  await expectLocation(page, 30, 30)
  await expect(nav.getByLabel('当前板内行').getByRole('option')).toHaveCount(1)
  await nav.getByRole('button', { name: '标记本行 1 颗完成', exact: true }).click()
  await expect.poll(() => completed(page)).toEqual([0, 2, 29, 899])
  await expect(nav.getByRole('button', { name: '下一颗未完成', exact: true })).toBeDisabled()
  await page.reload()
  await expect.poll(() => completed(page)).toEqual([0, 2, 29, 899])
  await page.getByRole('button', { name: '开始拼豆', exact: true }).click()
  await page.getByRole('button', { name: /^选择颜色 R / }).click()
  await nav.getByLabel('当前底板', { exact: true }).selectOption('3')
  await expect(nav).toContainText('这一底板的 R 已全部完成')
})

test('empty and clipped edge boards expose only valid targets', async ({ page }) => {
  await loadCraftPattern(page, { 899: 'R' })
  const nav = page.getByRole('region', { name: '跟拼导航' })
  await expect(nav).toContainText('这一底板是空白的')
  await expect(nav.getByRole('button', { name: '下一颗未完成', exact: true })).toBeDisabled()
  await expect(nav.getByRole('button', { name: '上一颗未完成', exact: true })).toBeDisabled()
  await expect(nav.getByRole('button', { name: '本行没有待完成的豆子' })).toBeDisabled()
  await nav.getByLabel('当前底板', { exact: true }).selectOption('3')
  await expectLocation(page, 30, 30)
  await nav.getByRole('button', { name: '上一颗未完成', exact: true }).click()
  await expectLocation(page, 30, 30)
  await nav.getByRole('button', { name: '标记本行 1 颗完成', exact: true }).click()
  await expect.poll(() => completed(page)).toEqual([899])
  await expect(nav).toContainText('这一底板已全部完成')
})

test('mobile locating opens the canvas and preserves navigation when returning to colors', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await loadCraftPattern(page, { 0: 'R', 899: 'R' })
  await page.getByRole('button', { name: '配色与用量', exact: true }).click()
  const nav = page.getByRole('region', { name: '跟拼导航' })
  await expect(nav).toBeVisible()
  await nav.getByLabel('当前底板', { exact: true }).selectOption('3')
  await expect(page.getByTestId('bead-canvas')).toBeVisible()
  await expectLocation(page, 30, 30)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const canvas = document
          .querySelector('[data-testid="bead-canvas"]')!
          .getBoundingClientRect()
        const viewport = document.querySelector('.canvas-viewport')!.getBoundingClientRect()
        const x = canvas.left + (canvas.width * 29.5) / 30
        const y = canvas.top + (canvas.height * 29.5) / 30
        return (
          x >= viewport.left && x <= viewport.right && y >= viewport.top && y <= viewport.bottom
        )
      }),
    )
    .toBe(true)
  await page.getByRole('button', { name: '配色与用量', exact: true }).click()
  await expect(nav.getByLabel('当前底板', { exact: true })).toHaveValue('3')
  await expect(nav.getByLabel('当前板内行', { exact: true })).toHaveValue('0')
  await nav.getByRole('button', { name: '标记本行 1 颗完成', exact: true }).click()
  await expect.poll(() => completed(page)).toEqual([899])
  await expect(nav).toContainText('本板：1 / 1 颗已完成')
})
