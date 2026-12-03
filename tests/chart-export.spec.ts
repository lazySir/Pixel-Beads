import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('export dialog applies completion and focus options to the downloaded crafting chart', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: /开始拼豆/ }).click()
  await page.getByRole('button', { name: '标记PB001全部完成' }).click()
  await page.getByRole('button', { name: /选择颜色 PB001/ }).click()
  await page.getByRole('button', { name: '导出图纸', exact: true }).click()
  await page.getByLabel('工图与打印显示已完成标记').check()
  await page.getByLabel('突出当前聚焦色 PB001').check()
  const focusedDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: /坐标工图 SVG/ }).click()
  const focused = await readFile((await (await focusedDownload).path())!, 'utf8')
  expect(focused.match(/data-completed="true"/g)).toHaveLength(177)
  expect(focused.match(/data-muted="true"/g)).toHaveLength(327)
  await page.getByLabel('工图与打印显示已完成标记').uncheck()
  await page.getByLabel('突出当前聚焦色 PB001').uncheck()
  const plainDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: /坐标工图 SVG/ }).click()
  const plain = await readFile((await (await plainDownload).path())!, 'utf8')
  expect(plain).not.toContain('data-completed="true"')
  expect(plain).not.toContain('data-muted="true"')
  expect(plain).toContain('已完成 177')
})

test('crafting PNG and SVG downloads carry the actual chart and completion marks', async ({
  page,
}) => {
  await page.goto('/')
  const svgDownload = page.waitForEvent('download')
  await page.evaluate(async () => {
    const { createProject } = await import('/src/lib/storage.ts')
    const { exportChartSVG } = await import('/src/lib/export.ts')
    const project = createProject(
      {
        width: 8,
        height: 8,
        cells: Array(64).fill('LONG_CUSTOM_ID'),
        palette: [{ id: 'LONG_CUSTOM_ID', name: '我的暖色', hex: '#DD7744' }],
      },
      '拼制图',
    )
    exportChartSVG({ ...project, completed: [0] }, { showCompleted: true })
  })
  const svgFile = await svgDownload
  const svg = await readFile((await svgFile.path())!, 'utf8')
  expect(svgFile.suggestedFilename()).toBe('拼制图-加工图.svg')
  expect(svg).toContain('data-completed="true"')
  expect(svg).toContain('LONG_CUSTOM_ID')

  const pngDownload = page.waitForEvent('download')
  await page.evaluate(async () => {
    const { createProject } = await import('/src/lib/storage.ts')
    const { exportChartPNG } = await import('/src/lib/export.ts')
    const project = createProject(
      {
        width: 8,
        height: 8,
        cells: Array(64).fill('LONG_CUSTOM_ID'),
        palette: [{ id: 'LONG_CUSTOM_ID', name: '我的暖色', hex: '#DD7744' }],
      },
      '拼制图',
    )
    await exportChartPNG({ ...project, completed: [0] }, { showCompleted: true })
  })
  const pngFile = await pngDownload
  const bytes = await readFile((await pngFile.path())!)
  expect(pngFile.suggestedFilename()).toBe('拼制图-加工图.png')
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  expect(bytes.readUInt32BE(16)).toBeGreaterThanOrEqual(1000)
  expect(bytes.readUInt32BE(20)).toBeGreaterThan(600)
  const image = await page.evaluate(async (base64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${base64}`
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const context = canvas.getContext('2d')!
    context.drawImage(img, 0, 0)
    const pixels = context.getImageData(0, 0, img.width, img.height).data
    let beadColorPixels = 0
    for (let index = 0; index < pixels.length; index += 4)
      if (pixels[index] === 221 && pixels[index + 1] === 119 && pixels[index + 2] === 68)
        beadColorPixels++
    return beadColorPixels
  }, bytes.toString('base64'))
  expect(image).toBeGreaterThan(20000)
})

test('maximum grid with 256 long labels stays within image bounds and renders as PNG', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.goto('/')
  const svg = await page.evaluate(async () => {
    const { createProject } = await import('/src/lib/storage.ts')
    const { buildChartSVG } = await import('/src/lib/export.ts')
    const palette = Array.from({ length: 256 }, (_, index) => ({
      id: `C${String(index).padStart(39, '0')}`,
      name: '宽名称'.repeat(26),
      hex: '#336699',
    }))
    return buildChartSVG(
      createProject(
        {
          width: 128,
          height: 128,
          cells: Array.from({ length: 16384 }, (_, index) => palette[index % 256].id),
          palette,
        },
        'W'.repeat(120),
      ),
    )
  })
  await page.setContent(svg)
  const bounds = await page.evaluate(() => {
    const svg = document.querySelector('svg')!
    const viewBox = svg.viewBox.baseVal
    const texts = Array.from(svg.querySelectorAll('[data-material] text'))
    return {
      width: svg.width.baseVal.value,
      height: svg.height.baseVal.value,
      overflow: texts.filter((element) => {
        const box = (element as SVGGraphicsElement).getBBox()
        return (
          box.x < 0 || box.x + box.width > viewBox.width + 1 || box.y + box.height > viewBox.height
        )
      }).length,
    }
  })
  expect(bounds.width).toBeLessThanOrEqual(8192)
  expect(bounds.height).toBeLessThanOrEqual(8192)
  expect(bounds.overflow).toBe(0)
  await page.goto('/')
  const download = page.waitForEvent('download')
  await page.evaluate(async () => {
    const { createProject } = await import('/src/lib/storage.ts')
    const { exportChartPNG } = await import('/src/lib/export.ts')
    const palette = Array.from({ length: 256 }, (_, index) => ({
      id: `C${String(index).padStart(39, '0')}`,
      name: '宽名称'.repeat(26),
      hex: '#336699',
    }))
    await exportChartPNG(
      createProject(
        {
          width: 128,
          height: 128,
          cells: Array.from({ length: 16384 }, (_, index) => palette[index % 256].id),
          palette,
        },
        'W'.repeat(120),
      ),
    )
  })
  const bytes = await readFile((await (await download).path())!)
  expect(bytes.readUInt32BE(16)).toBe(bounds.width)
  expect(bytes.readUInt32BE(20)).toBe(bounds.height)
})

test('print keeps long names in the page and board symbols readable at a fixed scale', async ({
  page,
}) => {
  await page.setViewportSize({ width: 703, height: 1032 })
  await page.goto('/')
  const html = await page.evaluate(async () => {
    const { createProject } = await import('/src/lib/storage.ts')
    const { buildPrintHTML } = await import('/src/lib/export.ts')
    const id = 'X'.repeat(40)
    const project = createProject(
      {
        width: 30,
        height: 30,
        cells: Array(900).fill(id),
        palette: [{ id, name: 'Y'.repeat(80), hex: '#336699' }],
      },
      'Z'.repeat(120),
    )
    return buildPrintHTML({ ...project, completed: [0] }, { showCompleted: true })
  })
  await page.emulateMedia({ media: 'print' })
  await page.setContent(html)
  const layout = await page.evaluate(() => ({
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
    boards: document.querySelectorAll('.board').length,
    symbolSize: Number.parseFloat(
      getComputedStyle(document.querySelector('[data-cell] text')!).fontSize,
    ),
    done: document.querySelectorAll('[data-completed]').length,
    boardWidths: Array.from(document.querySelectorAll('.board svg')).map(
      (svg) => svg.getBoundingClientRect().width,
    ),
  }))
  expect(layout.scroll).toBeLessThanOrEqual(layout.width + 1)
  expect(layout.boards).toBe(4)
  expect(layout.symbolSize).toBeGreaterThanOrEqual(10)
  expect(layout.done).toBe(1)
  expect(new Set(layout.boardWidths).size).toBe(1)
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true })
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
  expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(5)
})
