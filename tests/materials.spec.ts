import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import type { MaterialIdentity } from '../src/core/materials'
import type { InventoryBackup, InventorySnapshot } from '../src/lib/inventory'
import type { Project } from '../src/types'

const inventoryKey = 'pixel-beads:inventory:v1'
const colors = [
  { id: 'PB001', name: '可可黑', hex: '#362821' },
  { id: 'PB002', name: '牛奶白', hex: '#FFFDF6' },
]
const identities: MaterialIdentity[] = colors.map((color) => ({
  key: `material:1:studio:5:${color.id}:${color.hex}`,
  source: 'studio',
  code: color.id,
  name: color.name,
  hex: color.hex,
  beadSize: 5,
}))
const fixture: Project = {
  id: 'materials-browser-fixture',
  name: '备料流程测试',
  width: 8,
  height: 8,
  paletteId: 'studio-48',
  palette: colors,
  cells: Array.from({ length: 64 }, (_, index) =>
    index < 50 ? colors[0].id : index < 60 ? colors[1].id : null,
  ),
  completed: Array.from({ length: 20 }, (_, index) => index),
  beadSize: 5,
  createdAt: '2026-12-03T00:00:00.000Z',
  updatedAt: '2026-12-03T00:00:00.000Z',
}

async function importFixture(page: Page, project = fixture): Promise<void> {
  await page.goto('/')
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: '备料测试.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue(project.name)
  await page.getByRole('button', { name: '保存作品', exact: true }).click()
}

async function openPlanner(page: Page): Promise<Locator> {
  if ((page.viewportSize()?.width ?? 1440) < 760)
    await page.getByRole('button', { name: '配色与用量', exact: true }).click()
  await page.getByRole('button', { name: '库存与缺豆清单', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '库存与缺豆清单', exact: true })
  await expect(dialog.getByLabel('库存 PB001 5毫米', { exact: true })).toBeEnabled()
  return dialog
}

function row(dialog: Locator, code = 'PB001'): Locator {
  return dialog.locator('.material-row').filter({
    has: dialog.page().getByLabel(`库存 ${code} 5毫米`, { exact: true }),
  })
}

async function saveStock(dialog: Locator, code: string, value: string): Promise<void> {
  await dialog.getByLabel(`库存 ${code} 5毫米`, { exact: true }).fill(value)
  await dialog.getByRole('button', { name: `保存库存 ${code}`, exact: true }).click()
  await expect(dialog.getByRole('status').filter({ hasText: `${code} 库存已保存` })).toBeVisible()
  await expect(dialog.getByRole('button', { name: `保存库存 ${code}`, exact: true })).toBeDisabled()
}

async function rawInventory(page: Page): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), inventoryKey)
}

async function quantities(page: Page): Promise<Record<string, number>> {
  const raw = await rawInventory(page)
  if (!raw) return {}
  const saved = JSON.parse(raw) as InventorySnapshot
  return Object.fromEntries(saved.entries.map((entry) => [entry.identity.code, entry.quantity]))
}

async function downloadText(page: Page, button: Locator): Promise<string> {
  const pending = page.waitForEvent('download')
  await button.click()
  const downloaded = await pending
  const path = await downloaded.path()
  expect(path).not.toBeNull()
  return readFile(path!, 'utf8')
}

async function chooseBackup(dialog: Locator, backup: InventoryBackup): Promise<void> {
  await dialog.getByLabel('导入库存备份', { exact: true }).setInputFiles({
    name: '库存备份.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(dialog.locator('.inventory-import-preview')).toBeVisible()
}

test('materials distinguish unknown from zero and round fifty beads at ten percent to fifty-five', async ({
  page,
}) => {
  await importFixture(page)
  const dialog = await openPlanner(page)
  await expect(row(dialog).locator('.material-numbers strong')).toHaveText(['55 颗', '待盘点'])
  await expect(dialog.locator('.material-summary strong')).toHaveText(['66', '0', '2'])
  await saveStock(dialog, 'PB001', '0')
  await expect(row(dialog).locator('.material-numbers strong')).toHaveText(['55 颗', '55 颗'])
  await expect(dialog.locator('.material-summary strong')).toHaveText(['66', '55', '1'])
  await dialog.getByLabel('备豆筛选', { exact: true }).selectOption('unknown')
  await expect(dialog.locator('.material-row')).toHaveCount(1)
  await expect(row(dialog, 'PB002')).toBeVisible()
  await dialog.getByLabel('备豆筛选', { exact: true }).selectOption('short')
  await expect(dialog.locator('.material-row')).toHaveCount(1)
  await expect(row(dialog)).toBeVisible()
  await dialog.getByLabel('备豆筛选', { exact: true }).selectOption('all')
  await saveStock(dialog, 'PB001', '')
  await expect(row(dialog).locator('.material-numbers strong')).toHaveText(['55 颗', '待盘点'])
  expect(await quantities(page)).toEqual({})
})

test('remaining demand multiplies each unfinished copy and rejects invalid copy counts', async ({
  page,
}) => {
  await importFixture(page)
  const dialog = await openPlanner(page)
  await dialog.getByLabel('备豆计算范围', { exact: true }).selectOption('remaining')
  await dialog.getByLabel('制作份数', { exact: true }).fill('2')
  await expect(row(dialog).locator('.material-numbers strong').first()).toHaveText('66 颗')
  await expect(row(dialog, 'PB002').locator('.material-numbers strong').first()).toHaveText('22 颗')
  await expect(dialog.locator('.material-summary strong')).toHaveText(['88', '0', '2'])
  for (const invalid of ['', '0', '-1', '1.5', '1e2', '101']) {
    await dialog.getByLabel('制作份数', { exact: true }).fill(invalid)
    await expect(dialog.getByRole('alert')).toContainText('1–100 的整数')
    await expect(dialog.getByRole('button', { name: '导出备豆清单 CSV' })).toBeDisabled()
    await expect(dialog.locator('.material-summary')).toHaveCount(0)
  }
  await dialog.getByLabel('制作份数', { exact: true }).fill('100')
  await expect(row(dialog).locator('.material-numbers strong').first()).toHaveText('3,300 颗')
  await expect(dialog.getByRole('button', { name: '导出备豆清单 CSV' })).toBeEnabled()
  expect(await rawInventory(page)).toBeNull()
})

test('stock boundaries are validated without losing invalid or failed input', async ({ page }) => {
  await importFixture(page)
  const dialog = await openPlanner(page)
  const stock = dialog.getByLabel('库存 PB001 5毫米', { exact: true })
  await saveStock(dialog, 'PB001', '999999')
  const saved = await rawInventory(page)
  for (const invalid of ['-1', '1.5', '1e3', 'abc', '1000000']) {
    await stock.fill(invalid)
    await dialog.getByRole('button', { name: '保存库存 PB001', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('0–999999 的整数')
    await expect(stock).toHaveValue(invalid)
    expect(await rawInventory(page)).toBe(saved)
    await expect(dialog.getByRole('button', { name: '导出备豆清单 CSV' })).toBeDisabled()
  }
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem
    ;(window as Window & { restoreStockWrite?: () => void }).restoreStockWrite = () => {
      Storage.prototype.setItem = original
    }
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Simulated quota failure', 'QuotaExceededError')
      return original.call(this, name, value)
    }
  }, inventoryKey)
  await stock.fill('23')
  await dialog.getByRole('button', { name: '保存库存 PB001', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('库存保存失败')
  await expect(stock).toHaveValue('23')
  expect(await rawInventory(page)).toBe(saved)
  await page.evaluate(() =>
    (window as Window & { restoreStockWrite?: () => void }).restoreStockWrite?.(),
  )
  await dialog.getByRole('button', { name: '保存库存 PB001', exact: true }).click()
  await expect(
    dialog.getByRole('status').filter({ hasText: 'PB001 库存已保存为 23 颗' }),
  ).toBeVisible()
  expect(await quantities(page)).toEqual({ PB001: 23 })
})

test('two pages preserve different colors and recover from a same-color conflict with an explicit fresh edit', async ({
  page,
  context,
}) => {
  await importFixture(page)
  const first = await openPlanner(page)
  await saveStock(first, 'PB001', '10')
  const secondPage = await context.newPage()
  await secondPage.goto('/')
  await expect(secondPage.getByLabel('作品名称', { exact: true })).toHaveValue(fixture.name)
  const second = await openPlanner(secondPage)
  await second.getByLabel('库存 PB001 5毫米', { exact: true }).fill('25')
  await saveStock(first, 'PB001', '20')
  await expect(second.getByText(/另一页面更改了库存/)).toBeVisible()
  await second.getByRole('button', { name: '保存库存 PB001', exact: true }).click()
  await expect(second.getByRole('alert')).toContainText('另一标签页已更新库存')
  await expect(second.getByLabel('库存 PB001 5毫米', { exact: true })).toHaveValue('25')
  expect(await quantities(secondPage)).toEqual({ PB001: 20 })
  await second.getByRole('button', { name: '重新读取库存', exact: true }).last().click()
  await expect(second.getByLabel('库存 PB001 5毫米', { exact: true })).toHaveValue('25')
  await row(second).getByRole('button', { name: '放弃输入', exact: true }).click()
  await expect(second.getByLabel('库存 PB001 5毫米', { exact: true })).toHaveValue('20')
  await saveStock(second, 'PB001', '25')
  await first.getByRole('button', { name: '重新读取库存', exact: true }).last().click()
  await first.getByLabel('库存 PB001 5毫米', { exact: true }).fill('30')
  await second.getByLabel('库存 PB002 5毫米', { exact: true }).fill('4')
  await Promise.all([
    first.getByRole('button', { name: '保存库存 PB001', exact: true }).click(),
    second.getByRole('button', { name: '保存库存 PB002', exact: true }).click(),
  ])
  await expect.poll(() => quantities(page)).toEqual({ PB001: 30, PB002: 4 })
  await secondPage.close()
})

test('an edit begun with unknown stock needs explicit review before its conflict can be saved', async ({
  page,
  context,
}) => {
  await importFixture(page)
  const first = await openPlanner(page)
  const secondPage = await context.newPage()
  await secondPage.goto('/')
  const second = await openPlanner(secondPage)
  await second.getByLabel('库存 PB001 5毫米', { exact: true }).fill('25')
  await saveStock(first, 'PB001', '20')
  await expect(second.getByText(/另一页面更改了库存/)).toBeVisible()
  await second.getByRole('button', { name: '重新读取库存', exact: true }).last().click()
  await second.getByLabel('库存 PB001 5毫米', { exact: true }).fill('26')
  await second.getByRole('button', { name: '保存库存 PB001', exact: true }).click()
  await expect(second.getByRole('alert')).toContainText('另一标签页已更新库存')
  await expect(second.getByLabel('库存 PB001 5毫米', { exact: true })).toHaveValue('26')
  expect(await quantities(page)).toEqual({ PB001: 20 })
  await expect(row(second).getByText('最新库存：20 颗。上方保留你的输入。')).toBeVisible()
  await row(second).getByRole('button', { name: '核对后保留此输入', exact: true }).click()
  await expect(second.getByLabel('库存 PB001 5毫米', { exact: true })).toHaveValue('26')
  expect(await quantities(page)).toEqual({ PB001: 20 })
  await second.getByRole('button', { name: '保存库存 PB001', exact: true }).click()
  await expect(
    second.getByRole('status').filter({ hasText: 'PB001 库存已保存为 26 颗' }),
  ).toBeVisible()
  expect(await quantities(page)).toEqual({ PB001: 26 })
  await secondPage.close()
})

test('inventory backup previews changes and keeps or replaces quantities without accumulating on repeat import', async ({
  page,
}) => {
  await importFixture(page)
  const dialog = await openPlanner(page)
  await saveStock(dialog, 'PB001', '12')
  await dialog.getByText('备份与迁移库存', { exact: true }).click()
  const beforeDownload = await rawInventory(page)
  const exported = JSON.parse(
    await downloadText(page, dialog.getByRole('button', { name: '导出库存备份', exact: true })),
  ) as InventoryBackup
  expect(exported.format).toBe('pixel-beads-inventory')
  expect(exported.entries.map((entry) => entry.quantity)).toEqual([12])
  expect(await rawInventory(page)).toBe(beforeDownload)
  const incoming: InventoryBackup = {
    ...exported,
    entries: [
      { ...exported.entries[0], quantity: 7 },
      { identity: identities[1], quantity: 5 },
    ],
  }
  await chooseBackup(dialog, incoming)
  await expect(dialog.locator('.inventory-import-preview')).toContainText(
    '新增 1 项 · 相同 0 项 · 数量不同 1 项',
  )
  expect(await rawInventory(page)).toBe(beforeDownload)
  await expect(dialog.getByLabel('库存导入冲突处理')).toHaveValue('keep-existing')
  await dialog.getByRole('button', { name: '确认导入库存', exact: true }).click()
  await expect.poll(() => quantities(page)).toEqual({ PB001: 12, PB002: 5 })
  const kept = await rawInventory(page)
  await chooseBackup(dialog, incoming)
  await expect(dialog.locator('.inventory-import-preview')).toContainText(
    '新增 0 项 · 相同 1 项 · 数量不同 1 项',
  )
  await dialog.getByRole('button', { name: '确认导入库存', exact: true }).click()
  await expect(dialog.locator('.inventory-import-preview')).toHaveCount(0)
  expect(await rawInventory(page)).toBe(kept)
  await chooseBackup(dialog, incoming)
  await dialog.getByLabel('库存导入冲突处理').selectOption('replace')
  await dialog.getByRole('button', { name: '确认导入库存', exact: true }).click()
  await expect.poll(() => quantities(page)).toEqual({ PB001: 7, PB002: 5 })
  const replaced = await rawInventory(page)
  await chooseBackup(dialog, incoming)
  await expect(dialog.locator('.inventory-import-preview')).toContainText(
    '新增 0 项 · 相同 2 项 · 数量不同 0 项',
  )
  await dialog.getByLabel('库存导入冲突处理').selectOption('replace')
  await dialog.getByRole('button', { name: '确认导入库存', exact: true }).click()
  await expect(dialog.locator('.inventory-import-preview')).toHaveCount(0)
  expect(await rawInventory(page)).toBe(replaced)
})

test('an inventory backup preview becomes stale after another page saves and must be reviewed again', async ({
  page,
  context,
}) => {
  await importFixture(page)
  const first = await openPlanner(page)
  await saveStock(first, 'PB001', '12')
  const secondPage = await context.newPage()
  await secondPage.goto('/')
  const second = await openPlanner(secondPage)
  const incoming: InventoryBackup = {
    format: 'pixel-beads-inventory',
    version: 1,
    exportedAt: fixture.createdAt,
    entries: [{ identity: identities[0], quantity: 7 }],
  }
  await second.getByText('备份与迁移库存', { exact: true }).click()
  await chooseBackup(second, incoming)
  await second.getByLabel('库存导入冲突处理').selectOption('replace')
  await saveStock(first, 'PB001', '15')
  await expect(second.getByText(/另一页面更改了库存/)).toBeVisible()
  const latest = await rawInventory(page)
  await second.getByRole('button', { name: '确认导入库存', exact: true }).click()
  await expect(second.getByRole('alert')).toContainText('另一标签页已更新库存')
  expect(await rawInventory(page)).toBe(latest)
  await second.getByRole('button', { name: '重新读取库存', exact: true }).last().click()
  await expect(second.locator('.inventory-import-preview')).toHaveCount(0)
  await expect(second.getByLabel('库存 PB001 5毫米', { exact: true })).toHaveValue('15')
  await chooseBackup(second, incoming)
  await expect(second.locator('.inventory-import-preview')).toContainText('数量不同 1 项')
  await second.getByLabel('库存导入冲突处理').selectOption('replace')
  await second.getByRole('button', { name: '确认导入库存', exact: true }).click()
  await expect.poll(() => quantities(page)).toEqual({ PB001: 7 })
  await secondPage.close()
})

test('CSV retains unknown stock and neither exporting nor marking beads complete consumes inventory', async ({
  page,
}) => {
  await importFixture(page)
  let dialog = await openPlanner(page)
  await saveStock(dialog, 'PB001', '0')
  const before = await rawInventory(page)
  const csv = await downloadText(
    page,
    dialog.getByRole('button', { name: '导出备豆清单 CSV', exact: true }),
  )
  expect(csv.startsWith('\uFEFF')).toBe(true)
  const rows = csv.split('\r\n')
  expect(rows.find((line) => line.startsWith('"Studio 参考色","PB001"'))).toMatch(
    /,"50","20","50","55","0","55"$/,
  )
  expect(rows.find((line) => line.startsWith('"Studio 参考色","PB002"'))).toMatch(
    /,"10","0","10","11","未盘点","待盘点"$/,
  )
  expect(csv).toContain('"已知缺豆合计","55"')
  expect(await rawInventory(page)).toBe(before)
  await dialog.getByRole('button', { name: '关闭对话框', exact: true }).click()
  await page.getByRole('button', { name: '开始拼豆', exact: true }).click()
  await page.getByRole('button', { name: '标记PB001全部完成', exact: true }).click()
  dialog = await openPlanner(page)
  await dialog.getByLabel('备豆计算范围', { exact: true }).selectOption('remaining')
  await expect(row(dialog).locator('.material-numbers strong')).toHaveText(['0 颗', '0 颗'])
  expect(await rawInventory(page)).toBe(before)
})

for (const width of [320, 390]) {
  for (const theme of ['light', 'dark']) {
    test(`materials and inventory preview remain accessible at ${width}px in ${theme} theme`, async ({
      page,
    }) => {
      test.setTimeout(90_000)
      await page.setViewportSize({ width, height: 844 })
      await importFixture(page)
      if (theme === 'dark') await page.getByRole('button', { name: '切换深色模式' }).click()
      const dialog = await openPlanner(page)
      await dialog.getByLabel('制作份数', { exact: true }).fill('100')
      await saveStock(dialog, 'PB001', '999999')
      await dialog.getByText('备份与迁移库存', { exact: true }).click()
      await chooseBackup(dialog, {
        format: 'pixel-beads-inventory',
        version: 1,
        exportedAt: fixture.createdAt,
        entries: [{ identity: identities[0], quantity: 0 }],
      })
      const scan = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect
        .soft(
          scan.violations.map((violation) => ({
            id: violation.id,
            nodes: violation.nodes.map((node) => ({
              target: node.target,
              summary: node.failureSummary,
            })),
          })),
        )
        .toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      )
      const dimensions = await dialog.evaluate((element) => ({
        scroll: element.scrollWidth,
        client: element.clientWidth,
        overflowing: [
          ...element.querySelectorAll<HTMLElement>(
            '.material-summary > div, .material-numbers > div',
          ),
        ]
          .filter((child) => child.scrollWidth > child.clientWidth + 1)
          .map((child) => ({
            text: child.textContent,
            scroll: child.scrollWidth,
            client: child.clientWidth,
          })),
      }))
      expect.soft(dimensions.scroll).toBeLessThanOrEqual(dimensions.client + 1)
      expect.soft(dimensions.overflowing).toEqual([])
      await dialog.screenshot({ path: `test-results-core-13/materials-${width}-${theme}.png` })
      await dialog.getByRole('button', { name: '确认导入库存', exact: true }).focus()
      const confirm = (await dialog
        .getByRole('button', { name: '确认导入库存', exact: true })
        .boundingBox())!
      expect(confirm.y).toBeGreaterThanOrEqual(0)
      expect(confirm.y + confirm.height).toBeLessThanOrEqual(844)
    })
  }
}
