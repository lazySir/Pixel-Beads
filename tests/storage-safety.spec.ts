import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { Project } from '../src/types'

const LIBRARY = 'pixel-beads:library:v2'
const LEGACY = 'pixel-beads:projects:v1'
const DRAFT = 'pixel-beads:draft:v1'
function project(id: string, name: string): Project {
  return {
    id,
    name,
    paletteId: 'custom',
    width: 8,
    height: 8,
    cells: ['R', ...Array<string | null>(63).fill(null)],
    palette: [{ id: 'R', name: '红色', hex: '#CC3322' }],
    completed: [0],
    beadSize: 2.6,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  }
}
const A = project('safety-a', '当前作品A')
const B = project('safety-b', '待恢复作品B')
const container = (projects: Project[]) => ({
  format: 'pixel-beads-library',
  version: 1,
  projects,
  trash: [],
})

async function seed(
  page: Page,
  options: { draft?: string | Project; library?: string; legacy?: string } = {},
) {
  await page.addInitScript(
    ({ options, A, LIBRARY, LEGACY, DRAFT }) => {
      if (localStorage.getItem('storage-safety-seeded')) return
      localStorage.setItem('storage-safety-seeded', '1')
      localStorage.setItem(
        DRAFT,
        typeof options.draft === 'string' ? options.draft : JSON.stringify(options.draft ?? A),
      )
      if (options.library !== undefined) localStorage.setItem(LIBRARY, options.library)
      if (options.legacy !== undefined) localStorage.setItem(LEGACY, options.legacy)
    },
    { options, A, LIBRARY, LEGACY, DRAFT },
  )
  await page.goto('/')
}
async function library(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), LIBRARY)
}
async function showLibrary(page: Page) {
  await page.getByRole('button', { name: '我的作品', exact: true }).click()
}

test('moves works to the recycle bin, exports, restores and confirms permanent deletion', async ({
  page,
}) => {
  await seed(page, { legacy: JSON.stringify([A, B]) })
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  await showLibrary(page)
  await page.getByRole('button', { name: '删除待恢复作品B', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('已移入回收站')
  expect((await library(page)).projects.map((p: Project) => p.id)).toEqual([A.id])
  expect((await library(page)).trash[0].project).toEqual(B)
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).id, DRAFT),
  ).toBeUndefined()
  await page.getByRole('button', { name: '回收站', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出待恢复作品B', exact: true }).click()
  const downloaded = JSON.parse(await readFile((await (await download).path())!, 'utf8'))
  expect(downloaded.project).toEqual(B)
  await page.getByRole('button', { name: '永久删除待恢复作品B', exact: true }).click()
  expect((await library(page)).trash).toHaveLength(1)
  await page.getByRole('button', { name: '保留作品', exact: true }).click()
  await page.getByRole('button', { name: '恢复待恢复作品B', exact: true }).click()
  await expect(page.getByText('已恢复「待恢复作品B」。', { exact: true })).toBeVisible()
  expect((await library(page)).projects).toContainEqual(B)
  expect((await library(page)).trash).toEqual([])
  await page.getByRole('button', { name: '关闭对话框', exact: true }).click()
  await page.getByRole('button', { name: '删除待恢复作品B', exact: true }).click()
  await page.getByRole('button', { name: '回收站', exact: true }).click()
  await page.getByRole('button', { name: '永久删除待恢复作品B', exact: true }).click()
  await page.getByRole('button', { name: '确认永久删除', exact: true }).click()
  await expect(page.getByText('「待恢复作品B」已永久删除。', { exact: true })).toBeVisible()
  expect((await library(page)).trash).toEqual([])
  expect((await library(page)).projects.map((p: Project) => p.id)).toEqual([A.id])
})

test('updates an already open recycle bin when a queued deletion finishes', async ({ page }) => {
  await seed(page, { library: JSON.stringify(container([A, B])) })
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  await showLibrary(page)
  await page.evaluate(
    () =>
      new Promise<void>((acquired, reject) => {
        void navigator.locks
          .request('pixel-beads:library-write', async () => {
            await new Promise<void>((release) => {
              Object.assign(window, { releaseLibraryWrite: release })
              acquired()
            })
          })
          .catch(reject)
      }),
  )
  await page.getByRole('button', { name: '删除待恢复作品B', exact: true }).click()
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await navigator.locks.query()).pending?.some(
          (lock) => lock.name === 'pixel-beads:library-write',
        ),
      ),
    )
    .toBe(true)
  await page.getByRole('button', { name: '回收站', exact: true }).click()
  const recycleBin = page.getByRole('dialog', { name: '回收站', exact: true })
  await expect(
    recycleBin.getByText('回收站是空的。移除收藏作品后，可以在这里恢复。', { exact: true }),
  ).toBeVisible()
  expect((await library(page)).trash).toEqual([])
  await page.evaluate(() =>
    (window as unknown as { releaseLibraryWrite: () => void }).releaseLibraryWrite(),
  )
  await expect(page.locator('.toast')).toContainText('已移入回收站')
  expect((await library(page)).trash[0].project).toEqual(B)
  await expect(
    recycleBin.getByRole('button', { name: '恢复待恢复作品B', exact: true }),
  ).toBeVisible()
  await recycleBin.getByRole('button', { name: '恢复待恢复作品B', exact: true }).click()
  await expect(recycleBin.getByText('已恢复「待恢复作品B」。', { exact: true })).toBeVisible()
  expect((await library(page)).projects).toContainEqual(B)
  expect((await library(page)).trash).toEqual([])
})

test('protects a corrupt draft through startup and autosave, downloads raw text and requires explicit replacement', async ({
  page,
}) => {
  const raw = '{recoverable-original-draft'
  await seed(page, { draft: raw, library: JSON.stringify(container([A])) })
  await expect(page.getByText('上次存稿无法读取，原始内容已保护', { exact: true })).toBeVisible()
  await expect(page.locator('.canvas-meta')).toContainText('保存失败')
  await page.getByLabel('作品名称', { exact: true }).fill('新的安全创作')
  await expect(page.locator('.canvas-meta')).toContainText('保存失败')
  expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT)).toBe(raw)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载原始存稿', exact: true }).click()
  expect(await readFile((await (await download).path())!, 'utf8')).toBe(raw)
  await page.getByRole('button', { name: '替换损坏存稿…', exact: true }).click()
  expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT)).toBe(raw)
  await page.getByRole('button', { name: '取消替换', exact: true }).click()
  await page.reload()
  await expect(page.getByText('上次存稿无法读取，原始内容已保护', { exact: true })).toBeVisible()
  expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT)).toBe(raw)
  await page.getByLabel('作品名称', { exact: true }).fill('确认保留的新作品')
  await page.getByRole('button', { name: '替换损坏存稿…', exact: true }).click()
  await page.getByRole('button', { name: '确认用当前画面替换', exact: true }).click()
  await expect(page.getByText('上次存稿无法读取，原始内容已保护', { exact: true })).toHaveCount(0)
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).project.name, DRAFT),
  ).toBe('确认保留的新作品')
  await page.getByLabel('作品名称', { exact: true }).fill('自动保存已恢复')
  await expect
    .poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).project.name, DRAFT))
    .toBe('自动保存已恢复')
})

for (const [name, raw] of [
  ['damaged record', JSON.stringify([A, { ...B, completed: [63] }])],
  [
    'duplicate newer record',
    JSON.stringify([A, B, { ...B, name: '较新重复稿', updatedAt: '2026-12-03T01:00:00.000Z' }]),
  ],
  ['unreadable JSON', '{original-broken-library'],
]) {
  test(`refuses saving over ${name} without changing raw library`, async ({ page }) => {
    await seed(page, { library: raw })
    await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
    await page.getByRole('button', { name: '保存作品', exact: true }).click()
    await expect(page.locator('.toast')).toContainText('损坏或重复')
    expect(await page.evaluate((key) => localStorage.getItem(key), LIBRARY)).toBe(raw)
  })
}

test('rejects stale-card deletion after another real page saves a newer version', async ({
  page,
  context,
}) => {
  await seed(page, { library: JSON.stringify(container([A, B])) })
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  await showLibrary(page)
  const other = await context.newPage()
  await other.goto('/')
  await expect(other.locator('.canvas-meta')).toContainText('已自动保存')
  await showLibrary(other)
  await other
    .locator('.template-card')
    .filter({ has: other.getByRole('heading', { name: B.name, exact: true }) })
    .getByRole('button', { name: '打开', exact: true })
    .click()
  await other.getByLabel('作品名称', { exact: true }).fill('另一页面的新版本B')
  await other.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(other.locator('.toast')).toContainText('作品已收藏')
  await page.getByRole('button', { name: '删除待恢复作品B', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('另一页面更改了作品库')
  expect((await library(page)).projects.find((p: Project) => p.id === B.id).name).toBe(
    '另一页面的新版本B',
  )
  expect((await library(page)).trash).toEqual([])
})

test('isolates migrated library from old-page writes and offers explicit legacy backup recovery', async ({
  page,
  context,
}) => {
  const original = JSON.stringify([A, B])
  await seed(page, { legacy: original })
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('作品已收藏')
  const migrated = await page.evaluate((key) => localStorage.getItem(key), LIBRARY)
  expect(await page.evaluate((key) => localStorage.getItem(key), LEGACY)).toBe(original)
  const older = await context.newPage()
  await older.goto('/src/lib/storage.ts')
  const legacyUpdate = project('old-page-only', '旧版页面后续创作')
  await older.evaluate(
    ({ LEGACY, legacyUpdate }) => localStorage.setItem(LEGACY, JSON.stringify([legacyUpdate])),
    { LEGACY, legacyUpdate },
  )
  expect(await page.evaluate((key) => localStorage.getItem(key), LIBRARY)).toBe(migrated)
  await showLibrary(page)
  await page.getByRole('button', { name: '作品库备份', exact: true }).click()
  await page.getByText('旧版作品（1 件）', { exact: true }).click()
  const ordinary = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出全部作品', exact: true }).click()
  const normalBackup = JSON.parse(await readFile((await (await ordinary).path())!, 'utf8'))
  expect(
    normalBackup.projects.some(
      (entry: { project: Project }) => entry.project.id === legacyUpdate.id,
    ),
  ).toBe(false)
  const legacyDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出旧版作品备份', exact: true }).click()
  const legacyPath = (await (await legacyDownload).path())!
  const exported = JSON.parse(await readFile(legacyPath, 'utf8'))
  expect(exported.projects.map((entry: { project: Project }) => entry.project)).toEqual([
    legacyUpdate,
  ])
  await page.getByLabel('导入作品库备份', { exact: true }).setInputFiles({
    name: 'old-library.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(exported)),
  })
  await page.getByRole('button', { name: '作为新副本导入', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '作品库备份', exact: true })).toHaveCount(0)
  const recovered = (await library(page)).projects.find(
    (p: Project) => p.name === legacyUpdate.name,
  )
  expect(recovered.id).not.toBe(legacyUpdate.id)
  expect(recovered.completed).toEqual([0])
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0].id, LEGACY)).toBe(
    legacyUpdate.id,
  )
})

test('downloads damaged legacy data without blocking the current library backup', async ({
  page,
}) => {
  const raw = '{damaged-old-version-data'
  await seed(page, { library: JSON.stringify(container([A, B])), legacy: raw })
  await showLibrary(page)
  await page.getByRole('button', { name: '作品库备份', exact: true }).click()
  await page.getByText('旧版作品', { exact: true }).click()
  await expect(
    page.getByText('旧版作品数据包含损坏或重复的记录，无法生成完整备份。可下载原始数据留存。', {
      exact: true,
    }),
  ).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载旧版原始数据', exact: true }).click()
  expect(await readFile((await (await download).path())!, 'utf8')).toBe(raw)
  const currentDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出全部作品', exact: true }).click()
  const current = JSON.parse(await readFile((await (await currentDownload).path())!, 'utf8'))
  expect(current.projects).toHaveLength(2)
  expect(await page.evaluate((key) => localStorage.getItem(key), LEGACY)).toBe(raw)
})
