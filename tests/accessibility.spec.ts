import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

for (const theme of ['light', 'dark']) {
  test(`studio, gallery and dialogs have no detected WCAG A/AA violations in ${theme} theme`, async ({
    page,
  }) => {
    test.setTimeout(90_000)
    await page.goto('/')
    if (theme === 'dark') await page.getByRole('button', { name: '切换深色模式' }).click()
    for (const action of ['studio', 'available', 'crafting', 'export', 'gallery', 'dialog']) {
      if (action === 'available') await page.getByRole('button', { name: /可用豆色/ }).click()
      if (action === 'crafting') {
        await page.getByRole('button', { name: '关闭对话框' }).click()
        await page.getByRole('button', { name: '开始拼豆', exact: true }).click()
      }
      if (action === 'export')
        await page.getByRole('button', { name: '导出图纸', exact: true }).click()
      if (action === 'gallery') {
        await page.getByRole('button', { name: '关闭对话框' }).click()
        await page.getByRole('button', { name: '灵感图鉴', exact: true }).click()
      }
      if (action === 'dialog') await page.getByRole('button', { name: '快捷键帮助' }).click()
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(
        result.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
        })),
        `${theme}/${action}`,
      ).toEqual([])
    }
  })
}
