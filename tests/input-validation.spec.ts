import { expect, test, type Page } from '@playwright/test'
import type { Project } from '../src/types'

const futureProject: Project = {
  id: 'future-date-project',
  name: '未来日期作品',
  paletteId: 'custom',
  width: 8,
  height: 8,
  cells: ['INK', 'INK', ...Array(62).fill(null)],
  palette: [{ id: 'INK', name: '墨色', hex: '#253544' }],
  createdAt: '2099-01-01T00:00:00.000Z',
  updatedAt: '2099-01-01T00:00:00.000Z',
  completed: [0],
  beadSize: 2.6,
}

async function createBlank(page: Page, size = 32) {
  await page.getByRole('button', { name: '新建空白图纸', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '一张空白，无限可能' })
  await dialog.getByLabel('正方形画布尺寸').selectOption(String(size))
  await dialog.getByRole('button', { name: '创建图纸', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await expect(page.getByTestId('bead-count')).toHaveText('0')
}

async function saveAndReadDraft(page: Page): Promise<Project> {
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('作品已收藏')
  return page.evaluate(() => JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project)
}

test('pasted tabs in text become a readable project name that survives saving and reload', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await page.getByRole('button', { name: '文字图案', exact: true }).click()
  await page.getByLabel('文字内容', { exact: true }).fill('A\tB')
  await page.getByRole('button', { name: '创建文字图纸', exact: true }).click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('A B')
  const draft = await saveAndReadDraft(page)
  expect(draft.name).toBe('A B')
  expect(draft.cells.some(Boolean)).toBe(true)
  await page.reload()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('A B')
  await expect(page.getByTestId('bead-count')).toHaveText(
    draft.cells.filter(Boolean).length.toLocaleString('en-US'),
  )
  expect(errors).toEqual([])
})

test('a PNG filename containing a tab converts into a saveable project', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 8
    canvas.height = 8
    const context = canvas.getContext('2d')!
    context.fillStyle = '#ed7b35'
    context.fillRect(0, 0, 8, 8)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page
    .getByLabel('上传图片', { exact: true })
    .setInputFiles({ name: 'A\tB.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByAltText('待转换的原图')).toBeVisible()
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('A B')
  await expect(page.getByTestId('bead-count')).toHaveText('1,024')
  expect((await saveAndReadDraft(page)).name).toBe('A B')
  await page.reload()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('A B')
  await expect(page.getByTestId('bead-count')).toHaveText('1,024')
  expect(errors).toEqual([])
})

test('erasing the last bead is saved before switching to another project', async ({ page }) => {
  await page.goto('/')
  await createBlank(page)
  const canvas = page.getByTestId('bead-canvas')
  await canvas.focus()
  await canvas.press('Space')
  await expect(page.getByTestId('bead-count')).toHaveText('1')
  const original = await saveAndReadDraft(page)
  await page.getByRole('button', { name: '橡皮', exact: true }).click()
  await canvas.focus()
  await canvas.press('Space')
  await expect(page.getByTestId('bead-count')).toHaveText('0')
  await page.getByTitle('使用奶油小兔模板').click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('奶油小兔')
  const saved = await page.evaluate((id) => {
    const projects = JSON.parse(localStorage.getItem('pixel-beads:library:v2')!)
      .projects as Project[]
    return projects.find((project) => project.id === id)
  }, original.id)
  expect(saved).toBeDefined()
  expect(saved!.cells).toEqual(Array(32 * 32).fill(null))
  await page.getByRole('button', { name: '我的作品', exact: true }).click()
  await page
    .locator('.library-grid .template-card')
    .filter({ has: page.getByRole('heading', { name: original.name, exact: true }) })
    .getByRole('button', { name: '打开', exact: true })
    .click()
  await expect(page.getByTestId('bead-count')).toHaveText('0')
})

for (const size of [16, 32]) {
  test(`the first pointer click paints the top-left cell of a ${size} × ${size} board at 1280 × 720`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('/')
    await createBlank(page, size)
    // The board starts unfocused and partially below the fold. Focusing it must
    // not scroll it between the pointer event and the cell-coordinate lookup.
    await page.getByTestId('bead-canvas').click({ position: { x: 3, y: 3 } })
    await expect(page.getByTestId('bead-count')).toHaveText('1')
    const draft = await saveAndReadDraft(page)
    expect(draft.cells.flatMap((color, index) => (color ? [index] : []))).toEqual([0])
  })
}

test('importing a valid future-dated project creates a saveable local copy and preserves progress', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: 'future.pixel-beads.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(futureProject)),
  })
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue(futureProject.name)
  const imported = await saveAndReadDraft(page)
  expect(imported.id).not.toBe(futureProject.id)
  expect(imported.createdAt < futureProject.createdAt).toBe(true)
  expect(imported.updatedAt >= imported.createdAt).toBe(true)
  expect(imported).toMatchObject({ cells: futureProject.cells, completed: [0], beadSize: 2.6 })
  await page.reload()
  await expect(page.getByLabel('豆子直径', { exact: true })).toHaveValue('2.6')
  await page.getByRole('button', { name: '开始拼豆', exact: true }).click()
  await expect(page.locator('.craft-progress strong')).toContainText('已完成 1 / 2')
  await page.getByTitle('使用奶油小兔模板').click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('奶油小兔')
})

test('copying a future-dated saved project gives the copy valid dates and keeps bead size and progress', async ({
  page,
}) => {
  await page.addInitScript(
    (project) => localStorage.setItem('pixel-beads:library:v2', JSON.stringify([project])),
    futureProject,
  )
  await page.goto('/')
  await page.getByRole('button', { name: '我的作品', exact: true }).click()
  await page.getByRole('button', { name: `复制${futureProject.name}`, exact: true }).click()
  await expect(page.locator('.toast')).toContainText('副本已创建')
  const copy = await page.evaluate((id) => {
    const projects = JSON.parse(localStorage.getItem('pixel-beads:library:v2')!)
      .projects as Project[]
    return projects.find((project) => project.id !== id && project.name.endsWith(' 副本'))
  }, futureProject.id)
  expect(copy).toBeDefined()
  expect(copy!.createdAt < futureProject.createdAt).toBe(true)
  expect(copy!.updatedAt >= copy!.createdAt).toBe(true)
  expect(copy).toMatchObject({ cells: futureProject.cells, completed: [0], beadSize: 2.6 })
  await page
    .locator('.library-grid .template-card')
    .filter({ has: page.getByRole('heading', { name: copy!.name, exact: true }) })
    .getByRole('button', { name: '打开', exact: true })
    .click()
  expect((await saveAndReadDraft(page)).id).toBe(copy!.id)
  await page.getByRole('button', { name: '开始拼豆', exact: true }).click()
  await expect(page.locator('.craft-progress strong')).toContainText('已完成 1 / 2')
})
