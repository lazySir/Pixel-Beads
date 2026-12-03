import { expect, test, type Page } from '@playwright/test'

async function upload(page: Page) {
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 8
    c.height = 8
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#ff7733'
    ctx.fillRect(0, 0, 8, 4)
    return c.toDataURL().split(',')[1]
  })
  await page.getByLabel('上传图片', { exact: true }).setInputFiles({
    name: '待转换旧图.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  await expect(page.getByAltText('待转换的原图')).toBeVisible()
}

test('available colors constrain generation and remapping, persist, and reject no colors', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: /可用豆色/ }).click()
  const dialog = page.getByRole('dialog', { name: '只用手边的豆色' })
  await dialog.getByRole('button', { name: '清空选择', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '应用可用豆色', exact: true })).toBeDisabled()
  await dialog.getByLabel('搜索可用豆色').fill('PB001')
  await dialog.getByRole('checkbox', { name: /PB001/ }).check()
  await dialog.getByRole('button', { name: '应用可用豆色', exact: true }).click()
  await page.getByRole('button', { name: /将当前图纸匹配到此色卡/ }).click()
  await expect(page.getByRole('list', { name: '颜色清单' }).getByRole('listitem')).toHaveCount(1)
  await expect(page.getByTestId('bead-count')).toHaveText('504')
  await expect
    .poll(() =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!)
          .project.cells.filter(Boolean)
          .every((id: string) => id === 'PB001'),
      ),
    )
    .toBe(true)
  await page.reload()
  await expect(page.getByRole('button', { name: /可用豆色/ })).toContainText('1/48')
  await upload(page)
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('待转换旧图')
  await expect(page.getByRole('list', { name: '颜色清单' }).getByRole('listitem')).toHaveCount(1)
  await page.getByRole('button', { name: '全部颜色', exact: true }).click()
  await expect(page.getByRole('list', { name: '颜色清单' }).getByRole('listitem')).toHaveCount(48)
})

test('an unavailable Worker reports an error and releases the conversion state', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw new Error('Worker blocked')
      }
    } as unknown as typeof Worker
  })
  await page.goto('/')
  await upload(page)
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('转换')
  await expect(page.locator('.busy-overlay')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '生成拼豆图纸', exact: true })).toBeEnabled()
})

test('cancelled conversion cannot replace a newly created project', async ({ page }) => {
  await page.goto('/')
  await upload(page)
  let release!: () => void
  let hit!: () => void
  const requested = new Promise<void>((resolve) => {
    hit = resolve
  })
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/workers/convert.worker.ts*', async (route) => {
    hit()
    await delayed
    await route.continue().catch(() => {})
  })
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await requested
  try {
    await page.getByRole('button', { name: '取消转换', exact: true }).click()
    await page.getByRole('button', { name: '新建空白图纸', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '一张空白，无限可能' })
    await dialog.getByLabel('作品名称').fill('新的空白作品')
    await dialog.getByRole('button', { name: '创建图纸', exact: true }).click()
  } finally {
    release()
  }
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('新的空白作品')
  await expect(page.getByTestId('bead-count')).toHaveText('0')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
})

test('restores the actual MARD palette and grid on reload', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('转换色卡', { exact: true }).selectOption('mard-221')
  await page.getByRole('button', { name: /将当前图纸匹配到此色卡/ }).click()
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project.paletteId,
      ),
    )
    .toBe('mard-221')
  await page.reload()
  await expect(page.getByLabel('转换色卡', { exact: true })).toHaveValue('mard-221')
})

test('remapping obeys the color cap and undo remains saveable', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('slider', { name: '最大颜色数' }).fill('2')
  await page.getByRole('button', { name: '将当前图纸匹配到此色卡', exact: true }).click()
  await expect(page.getByRole('list', { name: '颜色清单' }).getByRole('listitem')).toHaveCount(2)
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.getByRole('list', { name: '颜色清单' }).getByRole('listitem')).toHaveCount(7)
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('作品已收藏')
  await page.getByTitle('使用奶油小兔模板').click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('奶油小兔')
})

test('remapping during crafting clears a focus color absent from the new palette', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '开始拼豆', exact: true }).click()
  await page.getByRole('button', { name: /选择颜色 PB001/ }).click()
  await page.getByLabel('转换色卡', { exact: true }).selectOption('mard-221')
  await page.getByRole('button', { name: '将当前图纸匹配到此色卡', exact: true }).click()
  await expect(page.getByRole('button', { name: '下一颗未完成', exact: true })).toBeEnabled()
  await expect(page.getByRole('region', { name: '跟拼导航' })).not.toContainText('没有 PB001')
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.getByRole('button', { name: '下一颗未完成', exact: true })).toBeEnabled()
})

test('a stale tab cannot overwrite newer work on pagehide, and can save its own copy', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  const stale = await context.newPage()
  await stale.goto('/')
  await expect(stale.locator('.canvas-meta')).toContainText('已自动保存')
  await page.getByLabel('作品名称', { exact: true }).fill('另一页的新稿')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  await stale.evaluate(() => dispatchEvent(new Event('pagehide')))
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project.name,
    ),
  ).toBe('另一页的新稿')
  await expect(stale.getByRole('alert')).toContainText('另一标签页')
  await stale.getByRole('button', { name: '本页另存为副本', exact: true }).click()
  await expect(stale.getByLabel('作品名称', { exact: true })).toHaveValue(/副本/)
  const gallery = await stale.evaluate(
    () => JSON.parse(localStorage.getItem('pixel-beads:library:v2')!).projects,
  )
  expect(gallery.some((p: { name: string }) => p.name === '另一页的新稿')).toBe(true)
  expect(gallery.some((p: { name: string }) => p.name.includes('副本'))).toBe(true)
  await stale.getByLabel('作品名称', { exact: true }).fill('副本继续编辑')
  await stale.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(stale.locator('.toast')).toContainText('作品已收藏')
})

test('conflict recovery preserves an undone draft alongside a newer gallery branch', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  const stale = await context.newPage()
  await stale.goto('/')
  await expect(stale.locator('.canvas-meta')).toContainText('已自动保存')
  await page.getByLabel('作品名称', { exact: true }).fill('收藏分支')
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project.name),
    )
    .toBe('森林小狐狸')
  await stale.getByRole('button', { name: '本页另存为副本', exact: true }).click()
  await expect(stale.getByRole('alert')).toHaveCount(0)
  await expect(stale.getByLabel('作品名称', { exact: true })).toHaveValue(/副本/)
  const names = await stale.evaluate(() =>
    JSON.parse(localStorage.getItem('pixel-beads:library:v2')!).projects.map(
      (p: { name: string }) => p.name,
    ),
  )
  expect(names).toContain('收藏分支')
  expect(names).toContain('森林小狐狸 · 另一页存稿')
})

test('a changed gallery exposes conflict recovery even when the draft is unchanged', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  const other = await context.newPage()
  await other.goto('/')
  await other.getByRole('button', { name: '我的作品', exact: true }).click()
  await other.getByRole('button', { name: '删除森林小狐狸', exact: true }).click()
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(page.getByRole('button', { name: '将本页另存为新作品', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '将本页另存为新作品', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
