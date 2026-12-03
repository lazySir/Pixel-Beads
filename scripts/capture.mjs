import { chromium, expect } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'
await mkdir('docs/images', { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({
  viewport: { width: 1440, height: 1050 },
  deviceScaleFactor: 1,
})
const errors = []
const baseURL = process.env.CAPTURE_URL || 'http://127.0.0.1:5173'
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(baseURL)
await page.waitForTimeout(1200)
await page.screenshot({ path: 'docs/images/workspace.png', fullPage: true })
await page.getByRole('button', { name: '矩形选区', exact: true }).click()
const canvas = page.getByTestId('bead-canvas')
const bounds = await canvas.boundingBox()
await page.mouse.move(bounds.x + (bounds.width * 6.5) / 32, bounds.y + (bounds.height * 3.5) / 32)
await page.mouse.down()
await page.mouse.move(bounds.x + (bounds.width * 14.5) / 32, bounds.y + (bounds.height * 13.5) / 32)
await page.mouse.up()
await page.getByRole('button', { name: '复制选区', exact: true }).click()
await page.getByRole('button', { name: '粘贴选区', exact: true }).click()
await page.getByLabel('粘贴起始列', { exact: true }).fill('23')
await page.getByLabel('粘贴起始行', { exact: true }).fill('2')
await page.getByLabel('粘贴起始行', { exact: true }).blur()
await expect(page.getByTestId('paste-outline')).toBeVisible()
await page.getByRole('button', { name: '关闭提示', exact: true }).click()
await page.screenshot({ path: 'docs/images/selection.png', fullPage: true })
await page.getByRole('button', { name: '取消粘贴', exact: true }).click()
await page.getByRole('button', { name: '画笔', exact: true }).click()
await page.getByRole('button', { name: '工图编号', exact: true }).click()
await page.screenshot({ path: 'docs/images/symbols.png', fullPage: true })
await page.getByRole('button', { name: '拼豆', exact: true }).click()
await page.getByRole('button', { name: '保存作品', exact: true }).click()
await page.getByRole('button', { name: '我的作品', exact: true }).click()
await page.getByRole('button', { name: '作品库备份', exact: true }).click()
const backupDownload = page.waitForEvent('download')
await page.getByRole('button', { name: '导出全部作品', exact: true }).click()
const downloadedBackup = await backupDownload
await page.getByLabel('导入作品库备份', { exact: true }).setInputFiles({
  name: downloadedBackup.suggestedFilename(),
  mimeType: 'application/json',
  buffer: await readFile(await downloadedBackup.path()),
})
await expect(page.getByRole('list', { name: '待导入作品' })).toBeVisible()
await page.screenshot({ path: 'docs/images/library-backup.png', fullPage: true })
await page.getByRole('button', { name: '关闭对话框' }).click()
await page.getByRole('button', { name: '创作工作台', exact: true }).click()
await page.getByRole('button', { name: '库存与缺豆清单', exact: true }).click()
const planner = page.getByRole('dialog', { name: '库存与缺豆清单', exact: true })
for (const [code, count] of [
  ['PB001', '150'],
  ['PB002', '30'],
  ['PB007', '100'],
]) {
  const field = planner.getByLabel(`库存 ${code} 5毫米`, { exact: true })
  if (await field.count()) {
    await field.fill(count)
    await planner.getByRole('button', { name: `保存库存 ${code}`, exact: true }).click()
    await expect(
      planner.getByRole('button', { name: `保存库存 ${code}`, exact: true }),
    ).toBeDisabled()
  }
}
await planner.locator('.modal-content').evaluate((element) => {
  element.scrollTop = 0
})
await page.screenshot({ path: 'docs/images/materials.png', fullPage: true })
await planner.getByRole('button', { name: '关闭对话框', exact: true }).click()
await page.getByRole('button', { name: '我的作品', exact: true }).click()
await page.getByRole('button', { name: '复制森林小狐狸', exact: true }).click()
await expect(page.getByRole('button', { name: '删除森林小狐狸 副本', exact: true })).toBeVisible()
await page.getByRole('button', { name: '删除森林小狐狸 副本', exact: true }).click()
await page.getByRole('button', { name: '回收站', exact: true }).click()
await expect(page.getByRole('dialog', { name: '回收站', exact: true })).toContainText(
  '森林小狐狸 副本',
)
await page.screenshot({ path: 'docs/images/recycle-bin.png', fullPage: true })
await page.getByRole('button', { name: '关闭对话框', exact: true }).click()
await page.getByRole('button', { name: '创作工作台', exact: true }).click()
await page.getByRole('button', { name: /可用豆色/ }).click()
await page.screenshot({ path: 'docs/images/available-colors.png', fullPage: true })
await page.getByRole('button', { name: '关闭对话框' }).click()
await page.getByRole('button', { name: '灵感图鉴', exact: true }).click()
await page.screenshot({ path: 'docs/images/gallery.png', fullPage: true })
await page.getByRole('button', { name: '创作工作台', exact: true }).click()
await page.getByRole('button', { name: /开始拼豆/ }).click()
await page.getByRole('button', { name: /选择颜色 PB001/ }).click()
await page.getByRole('button', { name: '下一颗未完成', exact: true }).click()
await page.getByRole('button', { name: /^标记本行/ }).click()
await page.getByRole('button', { name: '适应画布', exact: true }).click()
await page.locator('.canvas-meta').filter({ hasText: '已自动保存' }).waitFor()
await page.screenshot({ path: 'docs/images/crafting.png', fullPage: true })
await page.getByRole('button', { name: '导出图纸', exact: true }).click()
await page.getByLabel('工图与打印显示已完成标记').check()
await page.screenshot({ path: 'docs/images/export.png', fullPage: true })
const chartDownload = page.waitForEvent('download')
await page.getByRole('button', { name: /坐标工图 PNG/ }).click()
await (await chartDownload).saveAs('docs/images/chart.png')
await page.getByRole('button', { name: '关闭对话框' }).click()
await page.getByRole('button', { name: '切换深色模式' }).click()
await page.screenshot({ path: 'docs/images/dark.png', fullPage: true })
const mobile = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
})
await mobile.goto(baseURL)
await mobile.waitForTimeout(700)
await mobile.screenshot({ path: 'docs/images/mobile.png', fullPage: true })
console.log({
  errors,
  mobileOverflow: await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth),
})
await browser.close()
