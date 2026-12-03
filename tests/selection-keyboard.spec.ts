import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import type { Project } from '../src/types'

function fixture(name: string, paletteId = 'custom', color = '#ff0000'): Project {
  return {
    id: name,
    name,
    width: 8,
    height: 8,
    cells: Array.from({ length: 64 }, (_, index) => (index === 0 || index === 63 ? 'A1' : null)),
    palette: [{ id: 'A1', name: '测试颜色', hex: color }],
    paletteId,
    completed: [0, 63],
    beadSize: 5,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  }
}

async function openProject(page: Page, project: Project) {
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: 'selection-review.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue(project.name)
}

async function state(page: Page): Promise<Project> {
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  return page.evaluate(() => JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project)
}

async function copyFirstCell(page: Page) {
  await page.getByRole('button', { name: '矩形选区', exact: true }).click()
  const canvas = page.getByTestId('bead-canvas')
  await canvas.focus()
  await canvas.press('Space')
  await canvas.press('Control+c')
  await expect(page.getByRole('button', { name: '粘贴选区', exact: true })).toBeEnabled()
}

test('cross-project collision preserves MARD provenance, progress and undo', async ({ page }) => {
  await page.goto('/')
  await openProject(page, fixture('MARD-source', 'mard-221'))
  await copyFirstCell(page)
  await openProject(page, fixture('target', 'custom', '#0000ff'))
  const before = await state(page)
  await page.getByRole('button', { name: '粘贴选区', exact: true }).click()
  expect((await state(page)).cells).toEqual(before.cells)
  await page.getByRole('button', { name: '确认粘贴', exact: true }).click()
  const after = await state(page)
  expect(after.cells[0]).toBe('clip_1_A1')
  expect(after.cells[63]).toBe('A1')
  expect(after.completed).toEqual([63])
  expect(after.palette).toEqual([
    ...before.palette,
    { id: 'clip_1_A1', name: '测试颜色', hex: '#ff0000' },
  ])
  expect(after.paletteId).toBe('mixed-mard')
  await page.getByRole('button', { name: '导出图纸', exact: true }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: /项目文件 JSON/ }).click()
  const download = await pending
  const exported = JSON.parse(await readFile((await download.path())!, 'utf8'))
  expect(exported.attribution.author).toBe('MakeBead')
  expect(exported.attribution.changes).toContain('重新编号')
  await page.getByRole('button', { name: '关闭对话框', exact: true }).click()
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  const undone = await state(page)
  expect(undone.cells).toEqual(before.cells)
  expect(undone.completed).toEqual(before.completed)
  expect(undone.palette).toEqual(before.palette)
  expect(undone.paletteId).toBe(before.paletteId)
})

test('overlaying an empty MARD selection keeps Studio data and undo history unchanged', async ({
  page,
}) => {
  await page.goto('/')
  await openProject(page, fixture('transparent-MARD-source', 'mard-221'))
  await copyFirstCell(page)
  const canvas = page.getByTestId('bead-canvas')
  await canvas.press('ArrowRight')
  await canvas.press('Space')
  await canvas.press('Control+c')
  const target = fixture('transparent-studio-target', 'studio-48')
  target.palette = [{ id: 'PB001', name: '可可黑', hex: '#362821' }]
  target.cells = target.cells.map((id) => (id === null ? null : 'PB001'))
  await openProject(page, target)
  const before = await state(page)
  const undo = page.getByRole('button', { name: '撤销', exact: true })
  await expect(undo).toBeDisabled()
  await page.getByRole('button', { name: '粘贴选区', exact: true }).click()
  await expect(page.getByLabel('透明格覆盖目标', { exact: true })).not.toBeChecked()
  await page.getByRole('button', { name: '确认粘贴', exact: true }).click()
  const after = await state(page)
  expect(after.cells).toEqual(before.cells)
  expect(after.palette).toEqual(before.palette)
  expect.soft(after.paletteId).toBe(before.paletteId)
  await expect.soft(undo).toBeDisabled()
  expect(after.completed).toEqual(before.completed)
})

test('undoing a project change cancels an old paste preview while preserving its clipboard', async ({
  page,
}) => {
  await page.goto('/')
  await openProject(page, fixture('preview-undo'))
  await copyFirstCell(page)
  const before = await state(page)
  await page.getByRole('button', { name: '剪切选区', exact: true }).click()
  await page.getByRole('button', { name: '粘贴选区', exact: true }).click()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: '确认粘贴', exact: true })).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('button', { name: '确认粘贴', exact: true })).toHaveCount(0)
  await expect(page.getByTestId('paste-outline')).toHaveCount(0)
  const after = await state(page)
  expect(after.cells).toEqual(before.cells)
  expect(after.completed).toEqual(before.completed)
  await expect(page.getByRole('button', { name: '粘贴选区', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '粘贴选区', exact: true }).click()
  await openProject(page, fixture('preview-new-project'))
  await expect(page.getByRole('button', { name: '确认粘贴', exact: true })).toHaveCount(0)
  await expect(page.getByTestId('paste-outline')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '粘贴选区', exact: true })).toBeEnabled()
})

test('paste coordinates show the actual clamped destination after repeated edits', async ({
  page,
}) => {
  await page.goto('/')
  await openProject(page, fixture('coordinates'))
  await copyFirstCell(page)
  await page.getByRole('button', { name: '粘贴选区', exact: true }).click()
  const column = page.getByLabel('粘贴起始列', { exact: true })
  await column.fill('8')
  await column.blur()
  await expect(column).toHaveValue('8')
  await column.fill('128')
  await column.blur()
  await expect(column).toHaveValue('8')
  const row = page.getByLabel('粘贴起始行', { exact: true })
  await row.fill('8')
  await row.blur()
  await row.fill('128')
  await row.blur()
  await expect(row).toHaveValue('8')
  await page.getByRole('button', { name: '确认粘贴', exact: true }).click()
  const pasted = await state(page)
  expect(pasted.cells[63]).toBe('A1')
  expect(pasted.cells.filter(Boolean)).toHaveLength(2)
})

test('starting paste from its button focuses the canvas for arrow and Enter controls', async ({
  page,
}) => {
  await page.goto('/')
  await openProject(page, fixture('paste-keyboard'))
  await copyFirstCell(page)
  await page.getByRole('button', { name: '粘贴选区', exact: true }).click()
  await expect(page.getByTestId('bead-canvas')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByLabel('粘贴起始列', { exact: true })).toHaveValue('2')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: '确认粘贴', exact: true })).toHaveCount(0)
  expect((await state(page)).cells[1]).toBe('A1')
})

test('mobile keyboard paste from the colors tab reveals and focuses the preview', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await openProject(page, fixture('mobile-paste'))
  await copyFirstCell(page)
  await page.getByRole('button', { name: '配色与用量', exact: true }).click()
  await page.keyboard.press('Control+v')
  await expect(page.getByRole('button', { name: '确认粘贴', exact: true })).toBeVisible()
  await expect(page.getByTestId('bead-canvas')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByLabel('粘贴起始行', { exact: true })).toHaveValue('2')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: '确认粘贴', exact: true })).toHaveCount(0)
  expect((await state(page)).cells[8]).toBeNull()
})
