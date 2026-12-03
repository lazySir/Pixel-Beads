import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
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
