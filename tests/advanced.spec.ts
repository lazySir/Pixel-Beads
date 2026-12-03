import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

async function downloadText(page: Page, name: RegExp): Promise<{ name: string; content: string }> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  const download = await pending
  const path = await download.path()
  expect(path).not.toBeNull()
  return { name: download.suggestedFilename(), content: await readFile(path!, 'utf8') }
}

async function expectNoPageOverflow(page: Page): Promise<void> {
  const dimensions = await page.evaluate(() => ({
    viewport: innerWidth,
    page: document.documentElement.scrollWidth,
  }))
  expect(
    dimensions.page,
    'The page should fit the viewport; only the canvas may scroll internally.',
  ).toBeLessThanOrEqual(dimensions.viewport + 1)
}

test('upload converts transparent PNG into MARD colors and supports painting with the full palette', async ({
  page,
}) => {
  await page.goto('/')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 8
    canvas.height = 8
    const context = canvas.getContext('2d')!
    context.fillStyle = '#FAF4C8'
    context.fillRect(0, 0, 4, 4)
    context.fillStyle = '#63F347'
    context.fillRect(4, 0, 4, 4)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page.getByLabel('上传图片', { exact: true }).setInputFiles({
    name: '双色透明.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  await expect(page.getByAltText('待转换的原图')).toBeVisible()
  await page.getByLabel('转换色卡', { exact: true }).selectOption('mard-221')
  await page.getByRole('spinbutton', { name: '宽度', exact: true }).fill('8')
  await page.getByRole('spinbutton', { name: '宽度', exact: true }).blur()
  await expect(page.getByRole('spinbutton', { name: '高度', exact: true })).toHaveValue('8')
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('双色透明')
  await expect(page.getByTestId('bead-count')).toHaveText('32')
  await expect(page.getByRole('list', { name: '颜色清单' }).getByRole('listitem')).toHaveCount(2)
  await expect(page.getByRole('button', { name: /选择颜色 A1 Light Amber/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /选择颜色 B2 Green/ })).toBeVisible()

  await page.getByRole('button', { name: '全部颜色', exact: true }).click()
  await expect(page.getByRole('list', { name: '颜色清单' }).getByRole('listitem')).toHaveCount(221)
  await page.getByLabel('搜索颜色', { exact: true }).fill('A14')
  await page.getByRole('button', { name: /选择颜色 A14 Red/ }).click()
  const canvas = page.getByTestId('bead-canvas')
  await canvas.focus()
  for (let step = 0; step < 4; step++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(page.getByTestId('bead-count')).toHaveText('33')

  await page.getByRole('button', { name: '导出图纸', exact: true }).click()
  const exported = await downloadText(page, /项目文件 JSON/)
  const project = JSON.parse(exported.content).project
  expect(project).toMatchObject({ width: 8, height: 8, paletteId: 'mard-221' })
  expect(project.cells.slice(0, 8)).toEqual(['A1', 'A1', 'A1', 'A1', 'B2', 'B2', 'B2', 'B2'])
  expect(project.cells[32]).toBe('A14')
  expect(project.cells.slice(33)).toEqual(Array(31).fill(null))
})

test('crafting color completion survives automatic save and reload', async ({ page }) => {
  await page.goto('/')
  const total = Number((await page.getByTestId('bead-count').innerText()).replaceAll(',', ''))
  await page.getByRole('button', { name: '开始拼豆', exact: true }).click()
  await expect(page.getByText(`已完成 0 / ${total}`, { exact: true })).toBeVisible()
  const firstColor = page.getByRole('list', { name: '颜色清单' }).getByRole('listitem').first()
  const count = Number((await firstColor.locator('.color-quantity').innerText()).replace(/\D/g, ''))
  expect(count).toBeGreaterThan(0)
  await firstColor.getByRole('button', { name: /^标记.+全部完成$/ }).click()
  await expect(page.getByText(`已完成 ${count} / ${total}`, { exact: true })).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const draft = localStorage.getItem('pixel-beads:draft:v1')
        return draft ? JSON.parse(draft).project.completed.length : 0
      }),
    )
    .toBe(count)
  await page.reload()
  await page.getByRole('button', { name: '开始拼豆', exact: true }).click()
  await expect(page.getByText(`已完成 ${count} / ${total}`, { exact: true })).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', String(count))
  await page.getByRole('button', { name: '清空拼制进度', exact: true }).click()
  await expect(page.getByText(`已完成 0 / ${total}`, { exact: true })).toBeVisible()
  await expect(page.getByTestId('bead-count')).toHaveText(total.toLocaleString('en-US'))
})

test('gallery combines category and search filters and opens the selected template', async ({
  page,
}) => {
  await page.goto('/')
  await page
    .getByRole('navigation', { name: '主导航' })
    .getByRole('button', { name: '灵感图鉴', exact: true })
    .click()
  await page.getByRole('button', { name: '美味日常', exact: true }).click()
  await expect(page.getByRole('heading', { name: '午后拿铁', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '草莓季节', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '森林小狐狸', exact: true })).toHaveCount(0)
  await page.getByLabel('搜索模板', { exact: true }).fill('草莓')
  await expect(page.getByRole('heading', { name: '草莓季节', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '午后拿铁', exact: true })).toHaveCount(0)
  await page.getByLabel('搜索模板', { exact: true }).fill('不存在的模板名称')
  await expect(page.getByRole('heading', { name: '还没有找到这份灵感', exact: true })).toBeVisible()
  await page.getByLabel('搜索模板', { exact: true }).fill('草莓')
  await page.getByRole('button', { name: /美味日常.*草莓季节/ }).click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('草莓季节')
  await expect(page.getByTestId('bead-count')).not.toHaveText('0')
})

test('invalid project imports show an error and preserve the existing artwork', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByLabel('作品名称', { exact: true }).fill('导入失败也要保留的作品')
  const beforeCount = await page.getByTestId('bead-count').innerText()
  const beforeCanvas = await page
    .getByTestId('bead-canvas')
    .evaluate((element: HTMLCanvasElement) => element.toDataURL())
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: 'broken.pixel-beads.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"format":"pixel-beads","version":1,"project":{"cells":["unknown"]}}'),
  })
  await expect(page.getByRole('status').filter({ hasText: '项目文件无效' })).toBeVisible()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('导入失败也要保留的作品')
  await expect(page.getByTestId('bead-count')).toHaveText(beforeCount)
  expect(
    await page
      .getByTestId('bead-canvas')
      .evaluate((element: HTMLCanvasElement) => element.toDataURL()),
  ).toBe(beforeCanvas)
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await page.reload()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('导入失败也要保留的作品')
  await expect(page.getByTestId('bead-count')).toHaveText(beforeCount)
})

for (const width of [360, 390]) {
  test(`mobile navigation and workspace tabs remain usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await expect(page.getByTestId('bead-canvas')).toBeVisible()
    await expectNoPageOverflow(page)
    await page.getByRole('button', { name: '素材与设置', exact: true }).click()
    await expect(page.getByRole('heading', { name: '从灵感开始', exact: true })).toBeVisible()
    await expect(page.getByTestId('bead-canvas')).toBeHidden()
    await expectNoPageOverflow(page)
    await page.getByRole('button', { name: '配色与用量', exact: true }).click()
    await expect(page.getByTestId('bead-count')).toBeVisible()
    await expectNoPageOverflow(page)

    const navigation = page.getByRole('navigation', { name: '主导航' })
    await navigation.getByRole('button', { name: '灵感图鉴', exact: true }).click()
    await expect(page.getByLabel('搜索模板', { exact: true })).toBeVisible()
    await expectNoPageOverflow(page)
    await navigation.getByRole('button', { name: '我的作品', exact: true }).click()
    await expect(page.getByRole('heading', { name: '我的作品。', exact: true })).toBeVisible()
    await expectNoPageOverflow(page)
    await navigation.getByRole('button', { name: '使用指南', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: '第一份拼豆，从这里开始。', exact: true }),
    ).toBeVisible()
    await expectNoPageOverflow(page)
    await navigation.getByRole('button', { name: '创作工作台', exact: true }).click()
    await page.getByRole('button', { name: '创作画布', exact: true }).click()
    await expect(page.getByTestId('bead-canvas')).toBeVisible()
  })
}

test('SVG and CSV downloads contain the actual artwork and material quantities', async ({
  page,
}) => {
  await page.goto('/')
  const count = Number((await page.getByTestId('bead-count').innerText()).replaceAll(',', ''))
  await page.getByLabel('作品名称', { exact: true }).fill('狐狸 <礼物> & 手作')
  await page.getByRole('button', { name: '导出图纸', exact: true }).click()
  const svg = await downloadText(page, /SVG 矢量图纸/)
  expect(svg.name).toMatch(/\.svg$/)
  const parsed = await page.evaluate((content) => {
    const document = new DOMParser().parseFromString(content, 'image/svg+xml')
    return {
      error: document.querySelector('parsererror')?.textContent,
      title: document.querySelector('title')?.textContent,
      beads: document.querySelectorAll('rect').length,
      bounds: document.documentElement.getAttribute('viewBox'),
    }
  }, svg.content)
  expect(parsed.error).toBeUndefined()
  expect(parsed.title).toBe('狐狸 <礼物> & 手作')
  expect(parsed.beads).toBe(count)
  expect(parsed.bounds).toBe('0 0 768 768')

  const csv = await downloadText(page, /材料清单 CSV/)
  expect(csv.name).toMatch(/-材料清单\.csv$/)
  expect(csv.content).toContain('"色号","颜色","屏幕参考色","数量（颗）","占比"')
  const rows = csv.content.split('\r\n')
  const materialRows = rows.filter((row) => /^"PB\d+",/.test(row))
  expect(materialRows.length).toBeGreaterThan(0)
  const total = materialRows.reduce((sum, row) => sum + Number(row.match(/,(\d+),[^,]+$/)![1]), 0)
  expect(total).toBe(count)
  expect(csv.content).toContain(`"合计",,,${count},100%`)
})
