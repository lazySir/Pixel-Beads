import { expect, test, type Page } from '@playwright/test'

type SaveGate = { waiting: number; release: () => void }

async function delayLibraryWrites(page: Page, holdFrom = 1) {
  await page.evaluate((holdFrom) => {
    const native = navigator.locks.request.bind(navigator.locks)
    const queued: (() => void)[] = []
    let calls = 0
    let released = false
    const gate = {
      waiting: 0,
      release() {
        released = true
        queued.splice(0).forEach((run) => run())
      },
    }
    Object.assign(window, { asyncSaveGate: gate })
    navigator.locks.request = ((
      name: string,
      options: LockOptions,
      callback: LockGrantedCallback,
    ) => {
      if (name === 'pixel-beads:library-write' && ++calls >= holdFrom && !released) {
        gate.waiting++
        return new Promise((resolve, reject) => {
          queued.push(() => native(name, options, callback).then(resolve, reject))
        })
      }
      return native(name, options, callback)
    }) as LockManager['request']
  }, holdFrom)
}

async function waitForSave(page: Page, count = 1) {
  await page.waitForFunction(
    (count) => (window as unknown as { asyncSaveGate: SaveGate }).asyncSaveGate.waiting >= count,
    count,
  )
}

async function releaseSaves(page: Page) {
  await page.evaluate(() =>
    (window as unknown as { asyncSaveGate: SaveGate }).asyncSaveGate.release(),
  )
}

async function storedNames(page: Page) {
  return page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project
    const library = JSON.parse(localStorage.getItem('pixel-beads:library:v2')!).projects
    return { draft: draft.name, library: library.map((project: { name: string }) => project.name) }
  })
}

async function imageFile(page: Page, name: string) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 8
    canvas.height = 8
    const context = canvas.getContext('2d')!
    context.fillStyle = '#ED7B35'
    context.fillRect(0, 0, 8, 8)
    return canvas.toDataURL().split(',')[1]
  })
  return { name, mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }
}

test('draft conflict recovery preserves edits made while the copy is waiting to save', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  const other = await context.newPage()
  await other.goto('/')
  await expect(other.locator('.canvas-meta')).toContainText('已自动保存')
  await other.getByLabel('作品名称', { exact: true }).fill('另一页最新存稿')
  await expect(other.locator('.canvas-meta')).toContainText('已自动保存')
  await expect(page.getByRole('button', { name: '本页另存为副本', exact: true })).toBeVisible()
  await delayLibraryWrites(page, 2)
  await page.getByRole('button', { name: '本页另存为副本', exact: true }).click()
  await waitForSave(page)
  await page.getByLabel('作品名称', { exact: true }).fill('恢复等待期间的新修改')
  await releaseSaves(page)
  await expect(page.locator('.toast')).toContainText('当前修改仍保留')
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('恢复等待期间的新修改')
  expect(await storedNames(page)).toEqual({
    draft: '另一页最新存稿',
    library: expect.arrayContaining(['另一页最新存稿', '森林小狐狸 · 副本']),
  })
  await page.getByRole('button', { name: '本页另存为副本', exact: true }).click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue(
    '恢复等待期间的新修改 · 副本',
  )
  expect((await storedNames(page)).library).toContain('恢复等待期间的新修改 · 副本')
})

test('opening a template preserves canvas edits made while its previous work is saving', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  await delayLibraryWrites(page)
  await page.getByTitle('使用奶油小兔模板').click()
  await waitForSave(page)
  await page.getByLabel('作品名称', { exact: true }).fill('切换等待期间的新修改')
  await releaseSaves(page)
  await expect.poll(async () => (await storedNames(page)).library.length).toBe(1)
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('切换等待期间的新修改')
  await expect.poll(async () => (await storedNames(page)).draft).toBe('切换等待期间的新修改')
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('作品已收藏')
  expect((await storedNames(page)).library).toEqual(['切换等待期间的新修改'])
})

test('only the latest requested template opens when both switches wait for saving', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  await delayLibraryWrites(page)
  await page.getByTitle('使用奶油小兔模板').click()
  await waitForSave(page)
  await page.getByTitle('使用奶茶猫咪模板').click()
  await waitForSave(page, 2)
  await releaseSaves(page)
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('奶茶猫咪')
  await expect.poll(async () => (await storedNames(page)).draft).toBe('奶茶猫咪')
  expect((await storedNames(page)).library).toEqual(['森林小狐狸'])
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('作品已收藏')
  expect((await storedNames(page)).library).toEqual(
    expect.arrayContaining(['森林小狐狸', '奶茶猫咪']),
  )
})

test('a project import supersedes an earlier template waiting to save', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  const incoming = await page.evaluate(() => {
    const project = JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project
    return JSON.stringify({ ...project, id: 'async-import', name: '最后选择的项目文件' })
  })
  await delayLibraryWrites(page)
  await page.getByTitle('使用奶油小兔模板').click()
  await waitForSave(page)
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: '最后选择.json',
    mimeType: 'application/json',
    buffer: Buffer.from(incoming),
  })
  await waitForSave(page, 2)
  await releaseSaves(page)
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('最后选择的项目文件')
  await expect(page.locator('.toast')).toContainText('项目导入成功')
  await expect.poll(async () => (await storedNames(page)).draft).toBe('最后选择的项目文件')
})

test('a slow project file cannot replace a template selected after the import began', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const native = File.prototype.text
    const gate = { waiting: false, released: false, release: () => {} }
    Object.assign(window, { projectFileGate: gate })
    File.prototype.text = function () {
      if (this.name !== '迟到项目.json') return native.call(this)
      gate.waiting = true
      return new Promise<string>((resolve, reject) => {
        gate.release = () => {
          gate.released = true
          native.call(this).then(resolve, reject)
        }
      })
    }
  })
  await page.goto('/')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  const incoming = await page.evaluate(() => {
    const project = JSON.parse(localStorage.getItem('pixel-beads:draft:v1')!).project
    return JSON.stringify({ ...project, id: 'slow-import', name: '不应打开的迟到项目' })
  })
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: '迟到项目.json',
    mimeType: 'application/json',
    buffer: Buffer.from(incoming),
  })
  await page.waitForFunction(
    () => (window as unknown as { projectFileGate: { waiting: boolean } }).projectFileGate.waiting,
  )
  await page.getByTitle('使用奶油小兔模板').click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('奶油小兔')
  await page.evaluate(() =>
    (window as unknown as { projectFileGate: { release: () => void } }).projectFileGate.release(),
  )
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('奶油小兔')
  expect((await storedNames(page)).draft).toBe('奶油小兔')
  expect((await storedNames(page)).library).not.toContain('不应打开的迟到项目')
})

test('selecting another image cancels a completed conversion still waiting to save', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  const original = await page.getByLabel('作品名称', { exact: true }).inputValue()
  const oldImage = await imageFile(page, '旧图片结果.png')
  await page.getByLabel('上传图片', { exact: true }).setInputFiles(oldImage)
  await expect(page.getByAltText('待转换的原图')).toBeVisible()
  await delayLibraryWrites(page)
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await waitForSave(page)
  await page
    .getByLabel('上传图片', { exact: true })
    .setInputFiles({ ...oldImage, name: '新图片.png' })
  await expect(page.locator('.upload-zone')).toContainText('新图片.png')
  await releaseSaves(page)
  await expect.poll(async () => (await storedNames(page)).library.length).toBe(1)
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue(original)
  expect((await storedNames(page)).draft).toBe(original)
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('新图片')
})

test('changing conversion options cancels a completed result still waiting to save', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  const original = await page.getByLabel('作品名称', { exact: true }).inputValue()
  await page
    .getByLabel('上传图片', { exact: true })
    .setInputFiles(await imageFile(page, '旧参数结果.png'))
  await expect(page.getByAltText('待转换的原图')).toBeVisible()
  await delayLibraryWrites(page)
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await waitForSave(page)
  await page.getByRole('slider', { name: '最大颜色数' }).fill('2')
  await releaseSaves(page)
  await expect.poll(async () => (await storedNames(page)).library.length).toBe(1)
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue(original)
  expect((await storedNames(page)).draft).toBe(original)
})

test('opening a newer saved work with the current id does not overwrite it with the older canvas', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('作品已收藏')
  const other = await context.newPage()
  await other.goto('/')
  await expect(other.locator('.canvas-meta')).toContainText('已自动保存')
  await other.getByLabel('作品名称', { exact: true }).fill('另一页最新收藏')
  await other.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(other.locator('.toast')).toContainText('作品已收藏')
  await other.getByRole('button', { name: '撤销', exact: true }).click()
  await expect.poll(async () => (await storedNames(other)).draft).toBe('森林小狐狸')
  await page.getByLabel('作品名称', { exact: true }).fill('本页继续编辑的旧分支')
  await expect.poll(async () => (await storedNames(page)).draft).toBe('本页继续编辑的旧分支')
  await page.getByRole('button', { name: '我的作品', exact: true }).click()
  await page
    .locator('.template-card')
    .filter({ has: page.getByRole('heading', { name: '另一页最新收藏', exact: true }) })
    .getByRole('button', { name: '打开', exact: true })
    .click()
  await expect(page.getByRole('button', { name: '将本页另存为新作品', exact: true })).toBeVisible()
  expect((await storedNames(page)).library).toEqual(['另一页最新收藏'])
  expect((await storedNames(page)).draft).toBe('本页继续编辑的旧分支')
})
