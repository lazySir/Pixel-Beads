import { test, expect } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'

test('the production manifest covers the converter and verifies every bundled file', async () => {
  const manifest = JSON.parse(readFileSync(resolve('dist/precache-manifest.json'), 'utf8')) as {
    version: string
    assets: { url: string; revision: string }[]
  }
  expect(manifest.version).toMatch(/^[a-f0-9]{20}$/)
  expect(manifest.assets.some((asset) => /convert\.worker.*\.js$/.test(asset.url))).toBe(true)
  expect(manifest.assets.some((asset) => asset.url === './index.html')).toBe(true)
  const filesIn = (directory: string): string[] =>
    readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? filesIn(resolve(directory, entry.name))
        : [resolve(directory, entry.name)],
    )
  const allBuiltFiles = filesIn(resolve('dist'))
    .filter((file) => !['sw.js', 'precache-manifest.json'].includes(file.split(sep).at(-1)!))
    .sort()
  expect(manifest.assets.map((asset) => resolve('dist', asset.url)).sort()).toEqual(allBuiltFiles)
  for (const asset of manifest.assets) {
    const bytes = readFileSync(resolve('dist', asset.url))
    expect(createHash('sha256').update(bytes).digest('hex'), asset.url).toBe(asset.revision)
  }
})

test('first offline visit can load the lazy conversion worker and preserve editing', async ({
  page,
  context,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '让灵感，一颗颗成真。' })).toBeVisible()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
    timeout: 20_000,
  })
  expect(page.workers()).toHaveLength(0)

  const precached = await page.evaluate(async () => {
    const keys = await caches.keys()
    const appKey = keys.find((key) => key.startsWith('pixel-beads:'))
    if (!appKey) return []
    return (await (await caches.open(appKey)).keys()).map((request) => request.url)
  })
  expect(precached.some((url) => /convert\.worker.*\.js$/.test(url))).toBe(true)

  // Generate a local PNG in the browser; no server resource is needed later.
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 8
    canvas.height = 8
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ed7b35'
    ctx.fillRect(0, 0, 4, 8)
    ctx.fillStyle = '#fff0c8'
    ctx.fillRect(4, 0, 4, 8)
    return canvas.toDataURL('image/png').split(',')[1]
  })

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: '让灵感，一颗颗成真。' })).toBeVisible()
  await expect(page.getByText('离线模式 · 继续创作', { exact: true })).toBeVisible()
  await page.getByLabel('上传图片', { exact: true }).setInputFiles({
    name: 'offline-sample.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  await page.getByRole('button', { name: '生成拼豆图纸', exact: true }).click()
  await expect(page.getByTestId('bead-count')).toHaveText(/^1,?024$/, { timeout: 20_000 })
  await expect(page.getByRole('button', { name: '生成拼豆图纸', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('作品已收藏')
  await page.reload()
  await expect(page.getByTestId('bead-count')).toHaveText(/^1,?024$/)
  await page.getByRole('button', { name: '橡皮', exact: true }).click()
  await page.getByTestId('bead-canvas').click({ position: { x: 3, y: 3 } })
  await expect(page.getByTestId('bead-count')).toHaveText(/^1,?023$/)
  expect(errors).toEqual([])
})

test('an incomplete deployment cannot install a partial offline cache', async ({ browser }) => {
  const root = resolve('dist')
  const server = createServer((request, response) => {
    const pathname = new URL(request.url!, 'http://localhost').pathname
    if (pathname === '/') {
      response.writeHead(200, { 'Content-Type': 'text/html' })
      response.end('<!doctype html><title>Offline integrity test</title>')
      return
    }
    const file = resolve(root, pathname.slice(1))
    if (!file.startsWith(root + sep)) {
      response.writeHead(403).end()
      return
    }
    try {
      const body = readFileSync(file)
      response.writeHead(200, {
        'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream',
        'Cache-Control': 'no-store',
      })
      response.end(file.endsWith('favicon.svg') ? '<svg>changed after build</svg>' : body)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise<void>((resolveStarted) => server.listen(0, '127.0.0.1', resolveStarted))
  const address = server.address() as { port: number }
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await page.goto(`http://127.0.0.1:${address.port}/`)
    const state = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.register('/sw.js')
      const worker = registration.installing!
      if (worker.state === 'redundant') return worker.state
      return new Promise<string>((done) =>
        worker.addEventListener('statechange', () => {
          if (worker.state === 'redundant' || worker.state === 'activated') done(worker.state)
        }),
      )
    })
    expect(state).toBe('redundant')
    expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull()
    expect(
      await page.evaluate(async () =>
        (await caches.keys()).filter((key) => key.startsWith('pixel-beads:')),
      ),
    ).toEqual([])
  } finally {
    await context.close()
    server.closeAllConnections()
    await new Promise<void>((done, reject) =>
      server.close((error) => (error ? reject(error) : done())),
    )
  }
})

test('a subdirectory deployment waits to update until old pages close and cleans only its cache', async ({
  page,
  context,
}) => {
  const root = resolve('dist')
  let updateVersion = ''
  const mime: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
  }
  const server = createServer((request, response) => {
    const pathname = new URL(request.url!, 'http://localhost').pathname
    if (!pathname.startsWith('/bead-studio/')) {
      response.writeHead(404).end()
      return
    }
    const file = resolve(root, pathname.slice('/bead-studio/'.length) || 'index.html')
    if (!file.startsWith(root + sep)) {
      response.writeHead(403).end()
      return
    }
    try {
      let body = readFileSync(file)
      if (updateVersion && file.endsWith(`${sep}sw.js`))
        body = Buffer.from(
          body
            .toString()
            .replace(/const VERSION = "[a-f0-9]+";/, `const VERSION = "${updateVersion}";`),
        )
      response.writeHead(200, {
        'Content-Type': mime[extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      })
      response.end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise<void>((resolveStarted) => server.listen(0, '127.0.0.1', resolveStarted))
  const address = server.address() as { port: number }
  const url = `http://127.0.0.1:${address.port}/bead-studio/`
  try {
    await page.goto(url)
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 20_000,
    })
    await page.evaluate(async () => {
      localStorage.setItem('offline-update-proof', 'kept')
      await caches.open('unrelated-site-cache')
    })
    updateVersion = 'test-next-version'
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update())
    await page.waitForFunction(
      async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state === 'installed',
      undefined,
      { timeout: 20_000 },
    )
    await expect
      .poll(() =>
        page.evaluate(
          async () => (await caches.keys()).filter((key) => key.startsWith('pixel-beads:')).length,
        ),
      )
      .toBe(2)
    // A second deployment replaces the waiting bundle without growing cache use.
    const previousWaiting = await page.evaluateHandle(
      async () => (await navigator.serviceWorker.getRegistration())!.waiting,
    )
    updateVersion = 'test-newest-version'
    try {
      await expect
        .poll(
          () =>
            page.evaluate(
              async ({ previousWaiting, expectedCache }) => {
                const registration = (await navigator.serviceWorker.getRegistration())!
                await registration.update()
                const newest = registration.waiting
                if (!newest || newest === previousWaiting || newest.state !== 'installed')
                  return false
                const cacheName = await new Promise<unknown>((resolveName) => {
                  const channel = new MessageChannel()
                  const finish = (value: unknown) => {
                    clearTimeout(timeout)
                    channel.port1.close()
                    channel.port2.close()
                    resolveName(value)
                  }
                  const timeout = setTimeout(() => finish(null), 500)
                  channel.port1.onmessage = (event) => finish(event.data)
                  newest.postMessage({ type: 'PIXEL_BEADS_CACHE_NAME' }, [channel.port2])
                })
                return cacheName === expectedCache
              },
              {
                previousWaiting,
                expectedCache: `pixel-beads:${encodeURIComponent(url)}:test-newest-version`,
              },
            ),
          {
            timeout: 20_000,
            message: 'the newest deployment must finish installing as a new worker',
          },
        )
        .toBe(true)
    } finally {
      await previousWaiting.dispose()
    }
    await expect
      .poll(() =>
        page.evaluate(async () =>
          (await caches.keys()).some((key) => key.endsWith(':test-next-version')),
        ),
      )
      .toBe(false)
    await expect
      .poll(() =>
        page.evaluate(
          async () => (await caches.keys()).filter((key) => key.startsWith('pixel-beads:')).length,
        ),
      )
      .toBe(2)
    await page.waitForFunction(
      async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state === 'installed',
      undefined,
      { timeout: 20_000 },
    )
    // Reloading an existing tab must not force an update midway through work.
    await page.reload()
    expect(
      await page.evaluate(async () =>
        Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
      ),
    ).toBe(true)
    expect(await page.evaluate(() => localStorage.getItem('offline-update-proof'))).toBe('kept')
    await page.close()

    const reopened = await context.newPage()
    await reopened.goto(url)
    await expect
      .poll(() =>
        reopened.evaluate(async () =>
          (await caches.keys()).filter((key) => key.startsWith('pixel-beads:')),
        ),
      )
      .toEqual([`pixel-beads:${encodeURIComponent(url)}:test-newest-version`])
    expect(
      await reopened.evaluate(async () => (await caches.keys()).includes('unrelated-site-cache')),
    ).toBe(true)
    expect(await reopened.evaluate(() => localStorage.getItem('offline-update-proof'))).toBe('kept')
    await context.setOffline(true)
    await reopened.reload()
    await expect(reopened.getByRole('heading', { name: '让灵感，一颗颗成真。' })).toBeVisible()
    await reopened.close()
  } finally {
    server.closeAllConnections()
    await new Promise<void>((done, reject) =>
      server.close((error) => (error ? reject(error) : done())),
    )
  }
})

test('selection editing and whole-library backup work offline without replacing the draft', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
    timeout: 20_000,
  })
  await context.setOffline(true)
  await page.reload()
  const project = {
    id: 'offline-selection',
    name: '断网选区与备份',
    width: 8,
    height: 8,
    cells: ['R', ...Array(63).fill(null)],
    palette: [{ id: 'R', name: '红', hex: '#ff0000' }],
    paletteId: 'custom',
    completed: [0],
    beadSize: 5,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  }
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: 'offline.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await expect(page.getByTestId('bead-count')).toHaveText('1')
  await page.getByRole('button', { name: '矩形选区', exact: true }).click()
  const canvas = page.getByTestId('bead-canvas')
  await canvas.click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+v')
  await expect(canvas).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('bead-count')).toHaveText('2')
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('作品已收藏')
  const before = await page.evaluate(() => ({
    draft: localStorage.getItem('pixel-beads:draft:v1'),
    count: JSON.parse(localStorage.getItem('pixel-beads:library:v2')!).projects.length,
  }))
  await page.getByRole('button', { name: '我的作品', exact: true }).click()
  await page.getByRole('button', { name: '作品库备份', exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出全部作品', exact: true }).click()
  const download = await downloadPromise
  const bytes = readFileSync((await download.path())!)
  const backup = JSON.parse(bytes.toString('utf8'))
  expect(backup.format).toBe('pixel-beads-library')
  expect(backup.projects).toHaveLength(before.count)
  await page
    .getByLabel('导入作品库备份', { exact: true })
    .setInputFiles({ name: 'offline-backup.json', mimeType: 'application/json', buffer: bytes })
  await page.getByRole('button', { name: '作为新副本导入', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const after = await page.evaluate(() => ({
    draft: localStorage.getItem('pixel-beads:draft:v1'),
    count: JSON.parse(localStorage.getItem('pixel-beads:library:v2')!).projects.length,
  }))
  expect(after.draft).toBe(before.draft)
  expect(after.count).toBe(before.count * 2)
  await page.reload()
  await expect(page.getByTestId('bead-count')).toHaveText('2')
})

test('inventory planning, stock backups and recycle recovery work offline', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
    timeout: 20_000,
  })
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: '库存与缺豆清单', exact: true }).click()
  const planner = page.getByRole('dialog', { name: '库存与缺豆清单', exact: true })
  await planner.getByLabel('库存 PB001 5毫米', { exact: true }).fill('25')
  await planner.getByRole('button', { name: '保存库存 PB001', exact: true }).click()
  await expect(planner.getByRole('status')).toContainText('PB001 库存已保存')
  await planner.getByText('备份与迁移库存', { exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await planner.getByRole('button', { name: '导出库存备份', exact: true }).click()
  const stockFile = readFileSync((await (await downloadPromise).path())!)
  await planner.getByLabel('库存 PB001 5毫米', { exact: true }).fill('0')
  await planner.getByRole('button', { name: '保存库存 PB001', exact: true }).click()
  await expect(planner.getByRole('status')).toContainText('已保存为 0')
  await planner
    .getByLabel('导入库存备份', { exact: true })
    .setInputFiles({ name: 'stock.json', mimeType: 'application/json', buffer: stockFile })
  await planner.getByLabel('库存导入冲突处理').selectOption('replace')
  await planner.getByRole('button', { name: '确认导入库存', exact: true }).click()
  await expect(planner.getByLabel('库存 PB001 5毫米', { exact: true })).toHaveValue('25')
  await planner.getByRole('button', { name: '关闭对话框', exact: true }).click()
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('作品已收藏')
  await page.getByRole('button', { name: '我的作品', exact: true }).click()
  await page.getByRole('button', { name: '删除森林小狐狸', exact: true }).click()
  await page.getByRole('button', { name: '回收站', exact: true }).click()
  await page.getByRole('button', { name: '恢复森林小狐狸', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '回收站', exact: true })).toContainText(
    '回收站是空的',
  )
  await page.reload()
  await page.getByRole('button', { name: '库存与缺豆清单', exact: true }).click()
  await expect(page.getByLabel('库存 PB001 5毫米', { exact: true })).toHaveValue('25')
  await page.getByRole('button', { name: '关闭对话框', exact: true }).click()
  await page.getByRole('button', { name: '我的作品', exact: true }).click()
  await expect(page.locator('.library-grid')).toContainText('森林小狐狸')
})
