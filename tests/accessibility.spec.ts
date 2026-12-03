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

for (const width of [1440, 390, 320]) {
  for (const theme of ['light', 'dark']) {
    test(`selection, legend and backup remain accessible at ${width}px in ${theme} theme`, async ({
      page,
    }) => {
      test.setTimeout(120_000)
      await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
      await page.goto('/')
      if (theme === 'dark') await page.getByRole('button', { name: '切换深色模式' }).click()
      await page.getByRole('button', { name: '矩形选区', exact: true }).click()
      const canvas = page.getByTestId('bead-canvas')
      await canvas.scrollIntoViewIfNeeded()
      const box = (await canvas.boundingBox())!
      await page.mouse.move(box.x + (box.width * 12.5) / 32, box.y + (box.height * 8.5) / 32)
      await page.mouse.down()
      await page.mouse.move(box.x + (box.width * 21.5) / 32, box.y + (box.height * 21.5) / 32)
      await page.mouse.up()
      await page.getByRole('button', { name: '复制选区', exact: true }).click()
      await page.getByRole('button', { name: '粘贴选区', exact: true }).click()
      await page.getByLabel('粘贴起始列', { exact: true }).fill('30')
      await page.getByLabel('粘贴起始行', { exact: true }).fill('25')
      await page.getByLabel('粘贴起始行', { exact: true }).blur()
      await expect(canvas).toHaveAccessibleName(/粘贴预览/)
      if (await page.getByRole('button', { name: '关闭提示', exact: true }).isVisible())
        await page.getByRole('button', { name: '关闭提示', exact: true }).click()

      async function inspect(state: string, selector: string) {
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
            `${width}/${theme}/${state}`,
          )
          .toEqual([])
        expect
          .soft(
            await page.evaluate(() => document.documentElement.scrollWidth),
            `${width}/${theme}/${state} page overflow`,
          )
          .toBeLessThanOrEqual(width)
        await page
          .locator(selector)
          .screenshot({ path: `test-results-files-12/${state}-${width}-${theme}.png` })
      }

      await inspect('selection', '.editor')
      await page.getByRole('button', { name: '取消粘贴', exact: true }).click()
      if (width < 760) await page.getByRole('button', { name: '配色与用量', exact: true }).click()
      await expect(
        page.getByRole('list', { name: '颜色清单' }).locator('.symbol-badge').first(),
      ).toBeVisible()
      await inspect('legend', '.palette-panel')
      await page.getByRole('button', { name: '我的作品', exact: true }).click()
      await page.getByRole('button', { name: '作品库备份', exact: true }).click()
      const saved = {
        id: 'accessible-backup',
        name: '长名称作品与备份信息'.repeat(10),
        paletteId: 'custom',
        width: 8,
        height: 8,
        cells: ['R', ...Array(63).fill(null)],
        palette: [{ id: 'R', name: '红色', hex: '#CC3322' }],
        completed: [0],
        beadSize: 5,
        createdAt: '2026-12-03T00:00:00.000Z',
        updatedAt: '2026-12-03T00:00:00.000Z',
      }
      await page.getByLabel('导入作品库备份', { exact: true }).setInputFiles({
        name: '较长文件名的作品库备份与全部图纸资料.pixel-beads-library.json',
        mimeType: 'application/json',
        buffer: Buffer.from(
          JSON.stringify({
            format: 'pixel-beads-library',
            version: 1,
            exportedAt: '2026-12-03T00:00:00.000Z',
            projects: [{ format: 'pixel-beads', version: 1, project: saved }],
          }),
        ),
      })
      await expect(page.getByRole('list', { name: '待导入作品' })).toBeVisible()
      await inspect('backup', 'dialog[open]')
      await page.getByRole('button', { name: '作为新副本导入', exact: true }).focus()
      const confirm = (await page
        .getByRole('button', { name: '作为新副本导入', exact: true })
        .boundingBox())!
      expect(confirm.y).toBeGreaterThanOrEqual(0)
      expect(confirm.y + confirm.height).toBeLessThanOrEqual(width === 1440 ? 1000 : 844)
    })
  }
}

test('full imported material identifiers fit the legend without covering other columns', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  const id = 'clip_1_' + 'A'.repeat(33)
  const project = {
    id: 'long-color-accessibility',
    name: '长色号图例',
    paletteId: 'custom',
    width: 8,
    height: 8,
    cells: Array(64).fill(id),
    palette: [{ id, name: '长色号复制材料颜色名称', hex: '#CC3322' }],
    completed: [],
    beadSize: 5,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  }
  await page.getByLabel('导入项目文件', { exact: true }).setInputFiles({
    name: 'long-legend.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue(project.name)
  if (await page.getByRole('button', { name: '关闭提示', exact: true }).isVisible())
    await page.getByRole('button', { name: '关闭提示', exact: true }).click()
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 })
    if (width === 390) await page.getByRole('button', { name: '配色与用量', exact: true }).click()
    const bounds = await page.locator('.color-row').evaluate((element) => {
      const identity =
        element.querySelector('.color-id') || element.querySelector('.color-description strong')!
      const range = document.createRange()
      range.selectNodeContents(identity)
      return {
        textRight: range.getBoundingClientRect().right,
        descriptionRight: element.querySelector('.color-description')!.getBoundingClientRect()
          .right,
        quantityLeft: element.querySelector('.color-quantity')!.getBoundingClientRect().left,
        actionRight: element.querySelector('.row-action')!.getBoundingClientRect().right,
        rowRight: element.getBoundingClientRect().right,
        scrollWidth: element.parentElement!.scrollWidth,
        clientWidth: element.parentElement!.clientWidth,
      }
    })
    expect(bounds.textRight, `${width} full identifier`).toBeLessThanOrEqual(
      bounds.descriptionRight + 1,
    )
    expect(bounds.descriptionRight, `${width} quantity separation`).toBeLessThanOrEqual(
      bounds.quantityLeft,
    )
    expect(bounds.actionRight, `${width} replace button`).toBeLessThanOrEqual(bounds.rowRight)
    expect(bounds.scrollWidth, `${width} legend overflow`).toBeLessThanOrEqual(bounds.clientWidth)
    await page
      .locator('.palette-panel')
      .screenshot({ path: `test-results-files-12/legend-long-${width}.png` })
  }
})
