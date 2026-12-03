import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

function project(id: string, name: string) {
  return {
    id,
    name,
    paletteId: 'custom',
    width: 8,
    height: 8,
    palette: [{ id: 'red', name: '红色', hex: '#CC3322' }],
    cells: ['red', ...Array<string | null>(63).fill(null)],
    completed: [0],
    beadSize: 2.6,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  }
}

function backup(name = '迁移图纸') {
  return {
    format: 'pixel-beads-library',
    version: 1,
    exportedAt: '2026-12-03T00:00:00.000Z',
    projects: [{ format: 'pixel-beads', version: 1, project: project('source-one', name) }],
  }
}

async function mountBackup(
  page: Page,
  names = { saved: '已收藏', draft: '浏览器新稿', current: '当前画面' },
) {
  await page.goto('/')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  await page.evaluate(
    async ({ saved, draft, current }) => {
      const { default: React } = await import('/node_modules/.vite/deps/react.js')
      const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom_client.js')
      const { LibraryBackup } = await import('/src/components/LibraryBackup.tsx')
      localStorage.setItem('pixel-beads:library:v2', JSON.stringify([saved]))
      localStorage.setItem(
        'pixel-beads:draft:v1',
        JSON.stringify({ format: 'pixel-beads', version: 1, project: draft }),
      )
      document.querySelector<HTMLElement>('#root')!.style.display = 'none'
      const host = document.createElement('div')
      document.body.append(host)
      function Harness() {
        const [open, setOpen] = React.useState(true)
        const [imported, setImported] = React.useState([])
        return React.createElement(
          React.Fragment,
          null,
          React.createElement(
            'output',
            { 'data-testid': 'imported-library' },
            JSON.stringify(imported),
          ),
          open
            ? React.createElement(LibraryBackup, {
                current,
                onClose: () => setOpen(false),
                onImported: (projects) => {
                  setImported(projects)
                  setOpen(false)
                },
              })
            : null,
        )
      }
      ReactDOM.createRoot(host).render(React.createElement(Harness))
    },
    {
      saved: project('same-id', names.saved),
      draft: project('same-id', names.draft),
      current: project('same-id', names.current),
    },
  )
  await expect(page.getByRole('dialog', { name: '作品库备份', exact: true })).toBeVisible()
}

const file = (data: unknown, name = 'library.json') => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(data)),
})

test('exports saved, shared draft and current versions without altering the local originals', async ({
  page,
}) => {
  await mountBackup(page)
  const before = await page.evaluate(() => ({
    draft: localStorage.getItem('pixel-beads:draft:v1'),
    library: localStorage.getItem('pixel-beads:library:v2'),
  }))
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出全部作品', exact: true }).click()
  const path = await (await download).path()
  const exported = JSON.parse(await readFile(path!, 'utf8'))
  expect(
    exported.projects.map((entry: { project: { name: string } }) => entry.project.name),
  ).toEqual(['已收藏', '浏览器新稿 · 当前草稿', '当前画面 · 当前草稿'])
  expect(
    new Set(exported.projects.map((entry: { project: { id: string } }) => entry.project.id)).size,
  ).toBe(3)
  expect(
    await page.evaluate(() => ({
      draft: localStorage.getItem('pixel-beads:draft:v1'),
      library: localStorage.getItem('pixel-beads:library:v2'),
    })),
  ).toEqual(before)
  await expect(page.getByRole('dialog')).toContainText('不含原图、会话撤销历史和偏好设置')
})

for (const [label, damaged] of [
  ['unreadable JSON', '{broken'],
  ['an invalid saved entry', JSON.stringify([project('good', '完好作品'), { id: 'broken' }])],
  [
    'different entries sharing an ID',
    JSON.stringify([project('same', '第一幅'), project('same', '第二幅')]),
  ],
] as const) {
  test(`refuses incomplete library exports caused by ${label}`, async ({ page }) => {
    await mountBackup(page)
    await page.evaluate((raw) => localStorage.setItem('pixel-beads:library:v2', raw), damaged)
    const downloads: string[] = []
    page.on('download', (download) => downloads.push(download.suggestedFilename()))
    await page.getByRole('button', { name: '导出全部作品', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('现有作品库包含损坏或重复的记录')
    expect(downloads).toEqual([])
    expect(await page.evaluate(() => localStorage.getItem('pixel-beads:library:v2'))).toBe(damaged)
  })
}

test('refuses a complete export when the shared browser draft cannot be read', async ({ page }) => {
  await mountBackup(page)
  await page.evaluate(() => localStorage.setItem('pixel-beads:draft:v1', '{broken-draft'))
  const downloads: string[] = []
  page.on('download', (download) => downloads.push(download.suggestedFilename()))
  await page.getByRole('button', { name: '导出全部作品', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('浏览器存稿已损坏')
  expect(downloads).toEqual([])
  expect(await page.evaluate(() => localStorage.getItem('pixel-beads:draft:v1'))).toBe(
    '{broken-draft',
  )
})

test('previews a backup and appends copies beside the latest gallery without replacing the draft', async ({
  page,
}) => {
  await mountBackup(page)
  const input = page.getByLabel('导入作品库备份', { exact: true })
  await input.setInputFiles(file({ broken: true }))
  await expect(page.getByRole('alert')).toBeVisible()
  await input.setInputFiles(file(backup()))
  await expect(page.getByRole('list', { name: '待导入作品' })).toContainText('迁移图纸')
  await expect(page.getByRole('list', { name: '待导入作品' })).toContainText('已完成 1')
  const draftBefore = await page.evaluate(() => localStorage.getItem('pixel-beads:draft:v1'))
  await page.evaluate(
    (latest) => localStorage.setItem('pixel-beads:library:v2', JSON.stringify(latest)),
    [project('same-id', '确认前的新收藏'), project('source-one', '同编号原作品')],
  )
  await page.getByRole('button', { name: '作为新副本导入', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const returned = JSON.parse(await page.getByTestId('imported-library').innerText())
  expect(returned).toHaveLength(3)
  expect(returned.map((item: { name: string }) => item.name)).toEqual(
    expect.arrayContaining(['确认前的新收藏', '同编号原作品', '迁移图纸']),
  )
  expect(returned.find((item: { name: string }) => item.name === '迁移图纸').id).not.toBe(
    'source-one',
  )
  expect(await page.evaluate(() => localStorage.getItem('pixel-beads:draft:v1'))).toBe(draftBefore)
})

test('keeps import preview and the original gallery when quota is exhausted, then permits retry', async ({
  page,
}) => {
  await mountBackup(page)
  await page.getByLabel('导入作品库备份', { exact: true }).setInputFiles(file(backup()))
  const before = await page.evaluate(() => localStorage.getItem('pixel-beads:library:v2'))
  await page.evaluate(() => {
    const set = Storage.prototype.setItem
    Object.assign(window, {
      restoreBackupStorage: () => {
        Storage.prototype.setItem = set
      },
    })
    Storage.prototype.setItem = function (key, value) {
      if (key === 'pixel-beads:library:v2') throw new DOMException('full', 'QuotaExceededError')
      set.call(this, key, value)
    }
  })
  await page.getByRole('button', { name: '作为新副本导入', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('本地保存失败')
  await expect(page.getByRole('list', { name: '待导入作品' })).toContainText('迁移图纸')
  expect(await page.evaluate(() => localStorage.getItem('pixel-beads:library:v2'))).toBe(before)
  await page.evaluate(() =>
    (window as unknown as { restoreBackupStorage: () => void }).restoreBackupStorage(),
  )
  await page.getByRole('button', { name: '作为新副本导入', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('does not offer an import retry after copies were saved but the refreshed list cannot be read', async ({
  page,
}) => {
  await mountBackup(page)
  await page.getByLabel('导入作品库备份', { exact: true }).setInputFiles(file(backup()))
  await page.evaluate(() => {
    const get = Storage.prototype.getItem
    const set = Storage.prototype.setItem
    let saved = false
    Storage.prototype.setItem = function (key, value) {
      set.call(this, key, value)
      if (key === 'pixel-beads:library:v2') saved = true
    }
    Storage.prototype.getItem = function (key) {
      if (saved && key === 'pixel-beads:library:v2')
        throw new DOMException('unavailable', 'SecurityError')
      return get.call(this, key)
    }
    Object.assign(window, {
      readOriginalLibrary: () => get.call(localStorage, 'pixel-beads:library:v2'),
    })
  })
  await page.getByRole('button', { name: '作为新副本导入', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('作品已导入，但暂时无法刷新作品列表')
  await expect(page.getByRole('list', { name: '待导入作品' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '作为新副本导入', exact: true })).toBeDisabled()
  const raw = await page.evaluate(() =>
    (window as unknown as { readOriginalLibrary: () => string }).readOriginalLibrary(),
  )
  expect(JSON.parse(raw).projects.map((item: { name: string }) => item.name)).toEqual([
    '迁移图纸',
    '已收藏',
  ])
})

test('ignores a slower previously selected file and fits the import preview on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mountBackup(page)
  await page.evaluate(() => {
    const original = File.prototype.text
    File.prototype.text = function () {
      if (this.name !== 'slow.json') return original.call(this)
      return new Promise<string>((resolve) => {
        Object.assign(window, {
          releaseOldBackup: () => {
            void original.call(this).then(resolve)
          },
        })
      })
    }
  })
  const input = page.getByLabel('导入作品库备份', { exact: true })
  await input.setInputFiles(file(backup('过时文件'), 'slow.json'))
  await input.setInputFiles(file(backup('最新文件'), 'new.json'))
  await expect(page.getByRole('list', { name: '待导入作品' })).toContainText('最新文件')
  await page.evaluate(() =>
    (window as unknown as { releaseOldBackup: () => void }).releaseOldBackup(),
  )
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await expect(page.getByRole('list', { name: '待导入作品' })).not.toContainText('过时文件')
  expect(
    await page.getByRole('dialog').evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth),
  ).toBe(true)
  await page.getByRole('button', { name: '作为新副本导入', exact: true }).scrollIntoViewIfNeeded()
  await expect(page.getByRole('button', { name: '作为新副本导入', exact: true })).toBeInViewport()
})

test('rejects an empty backup and refuses to erase damaged existing library records', async ({
  page,
}) => {
  await mountBackup(page)
  const input = page.getByLabel('导入作品库备份', { exact: true })
  await input.setInputFiles(file({ ...backup(), projects: [] }))
  await expect(page.getByRole('alert')).toContainText('没有可备份或导入的作品')
  await expect(page.getByRole('button', { name: '作为新副本导入', exact: true })).toBeDisabled()
  await input.setInputFiles(file(backup()))
  await page.evaluate(() => localStorage.setItem('pixel-beads:library:v2', '{broken'))
  await page.getByRole('button', { name: '作为新副本导入', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('现有作品库包含损坏')
  await expect(page.getByRole('list', { name: '待导入作品' })).toContainText('迁移图纸')
  expect(await page.evaluate(() => localStorage.getItem('pixel-beads:library:v2'))).toBe('{broken')
})
