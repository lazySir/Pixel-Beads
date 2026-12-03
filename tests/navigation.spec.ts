import { expect, test, type CDPSession, type Page } from '@playwright/test'

test('dimension typing commits only on blur or Enter and keeps the locked ratio', async ({
  page,
}) => {
  await page.goto('/')
  const width = page.getByRole('spinbutton', { name: '宽度', exact: true })
  const height = page.getByRole('spinbutton', { name: '高度', exact: true })
  await page.getByRole('button', { name: '32 × 32', exact: true }).click()
  await width.focus()
  await width.press('ControlOrMeta+A')
  await width.press('Backspace')
  await width.pressSequentially('64')
  await expect(width).toHaveValue('64')
  await expect(height).toHaveValue('32')
  await width.press('Enter')
  await expect(height).toHaveValue('64')
  await height.fill('')
  await height.blur()
  await expect(height).toHaveValue('64')
  await page.getByRole('button', { name: '解除比例锁定', exact: true }).click()
  await height.fill('32')
  await height.blur()
  await page.getByRole('button', { name: '锁定宽高比例', exact: true }).click()
  await width.fill('96')
  await width.blur()
  await expect(height).toHaveValue('48')
  await page.getByRole('button', { name: '24 × 24', exact: true }).click()
  await expect(width).toHaveValue('24')
  await expect(height).toHaveValue('24')
})

async function mountCanvas(
  page: Page,
  options: { crafting?: boolean; size?: number; zoom?: number } = {},
) {
  await page.goto('/')
  await page.evaluate(async (settings) => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js')
    const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { BeadCanvas } = await import('/src/components/BeadCanvas.tsx')
    document.querySelector<HTMLElement>('#root')!.style.display = 'none'
    const host = document.createElement('div')
    host.style.cssText = 'width:380px;max-width:100%;margin:20px auto'
    document.body.append(host)
    const size = settings.size ?? 32
    const project = {
      id: 'navigation-fixture',
      name: '触控测试',
      width: size,
      height: size,
      cells: Array(size * size).fill(settings.crafting ? 'R' : null),
      palette: [{ id: 'R', name: '红色', hex: '#FF0000' }],
      paletteId: 'custom',
      createdAt: '2026-12-03T00:00:00.000Z',
      updatedAt: '2026-12-03T00:00:00.000Z',
      completed: [],
      beadSize: 5,
    }
    function Harness() {
      const [pattern, setPattern] = React.useState(project)
      const [zoom, setZoom] = React.useState(settings.zoom ?? 1)
      const [target, setTarget] = React.useState(undefined)
      const [commits, setCommits] = React.useState(0)
      return React.createElement(
        React.Fragment,
        null,
        React.createElement(
          'output',
          { 'data-testid': 'harness-state' },
          JSON.stringify({
            painted: pattern.cells.filter(Boolean).length,
            completed: pattern.completed,
            zoom,
            commits,
          }),
        ),
        React.createElement(
          'button',
          { onClick: () => setTarget({ index: (size - 4) * size + size - 4, token: Date.now() }) },
          '定位目标',
        ),
        React.createElement(BeadCanvas, {
          project: pattern,
          tool: 'pencil',
          color: 'R',
          mode: 'symbols',
          grid: true,
          boards: true,
          zoom,
          brush: 1,
          mirror: false,
          crafting: !!settings.crafting,
          focusColor: null,
          navigationTarget: target,
          onZoom: setZoom,
          onChange: (next) => {
            setPattern({ ...pattern, ...next })
            setCommits((count) => count + 1)
          },
          onPick: () => {},
          onHover: () => {},
          onComplete: (indices) =>
            setPattern({ ...pattern, completed: [...pattern.completed, ...indices] }),
        }),
      )
    }
    ReactDOM.createRoot(host).render(React.createElement(Harness))
  }, options)
  await expect(page.getByTestId('harness-state')).toBeVisible()
  await expect(page.locator('.canvas-viewport:visible')).toBeVisible()
}

async function state(
  page: Page,
): Promise<{ painted: number; completed: number[]; zoom: number; commits: number }> {
  return JSON.parse((await page.getByTestId('harness-state').textContent())!)
}

async function center(page: Page) {
  const bounds = await page.locator('.canvas-viewport:visible').boundingBox()
  return { x: bounds!.x + bounds!.width / 2, y: bounds!.y + bounds!.height / 2 }
}

async function touch(
  client: CDPSession,
  type: string,
  points: { x: number; y: number; id: number }[],
) {
  await client.send('Input.dispatchTouchEvent', { type, touchPoints: points })
}

test('a second finger rolls back the stroke, pinches and pans, then a fresh tap paints once', async ({
  page,
}) => {
  await mountCanvas(page)
  const client = await page.context().newCDPSession(page)
  const { x, y } = await center(page)
  await touch(client, 'touchStart', [{ x: x - 30, y, id: 1 }])
  await touch(client, 'touchMove', [{ x: x - 20, y, id: 1 }])
  await touch(client, 'touchStart', [
    { x: x - 20, y, id: 1 },
    { x: x + 20, y, id: 2 },
  ])
  await touch(client, 'touchMove', [
    { x: x - 70, y, id: 1 },
    { x: x + 70, y, id: 2 },
  ])
  await expect.poll(async () => (await state(page)).zoom).toBeGreaterThan(2)
  const beforePan = await page.locator('.canvas-viewport:visible').evaluate((el) => el.scrollLeft)
  await touch(client, 'touchMove', [
    { x: x - 100, y: y - 30, id: 1 },
    { x: x + 40, y: y - 30, id: 2 },
  ])
  await expect
    .poll(async () => page.locator('.canvas-viewport:visible').evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(beforePan + 20)
  await touch(client, 'touchEnd', [{ x: x - 100, y: y - 30, id: 1 }])
  await touch(client, 'touchMove', [{ x: x - 90, y: y - 30, id: 1 }])
  await touch(client, 'touchEnd', [])
  expect(await state(page)).toMatchObject({ painted: 0, commits: 0 })
  await touch(client, 'touchStart', [{ x, y, id: 3 }])
  await touch(client, 'touchEnd', [])
  await expect.poll(async () => (await state(page)).painted).toBe(1)
  expect((await state(page)).commits).toBe(1)
})

test('touch cancellation discards the draft and unrelated pointer release cannot commit it', async ({
  page,
}) => {
  await mountCanvas(page)
  const client = await page.context().newCDPSession(page)
  const { x, y } = await center(page)
  await touch(client, 'touchStart', [{ x, y, id: 1 }])
  await touch(client, 'touchMove', [{ x: x + 40, y, id: 1 }])
  await page
    .locator('canvas:visible')
    .dispatchEvent('pointerup', { pointerId: 999, pointerType: 'touch' })
  expect((await state(page)).commits).toBe(0)
  await touch(client, 'touchCancel', [])
  expect(await state(page)).toMatchObject({ painted: 0, commits: 0 })
})

test('pinching in crafting mode does not mark a bead complete', async ({ page }) => {
  await mountCanvas(page, { crafting: true })
  const client = await page.context().newCDPSession(page)
  const { x, y } = await center(page)
  await touch(client, 'touchStart', [{ x: x - 20, y, id: 1 }])
  await touch(client, 'touchStart', [
    { x: x - 20, y, id: 1 },
    { x: x + 20, y, id: 2 },
  ])
  await touch(client, 'touchMove', [
    { x: x - 60, y, id: 1 },
    { x: x + 60, y, id: 2 },
  ])
  await touch(client, 'touchEnd', [])
  expect((await state(page)).completed).toEqual([])
})

test('navigation brings a distant target into view and can return to the same target', async ({
  page,
}) => {
  await mountCanvas(page, { size: 128, zoom: 8 })
  await page.getByRole('button', { name: '定位目标', exact: true }).click()
  const view = page.locator('.canvas-viewport:visible')
  await expect.poll(async () => view.evaluate((el) => el.scrollLeft)).toBeGreaterThan(1500)
  await expect.poll(async () => view.evaluate((el) => el.scrollTop)).toBeGreaterThan(1500)
  await expect(page.locator('canvas:visible')).toHaveAccessibleName(/当前第125行第125列/)
  const visible = await view.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const board = el.querySelector('canvas')!.getBoundingClientRect()
    const x = board.left + (board.width * 124.5) / 128
    const y = board.top + (board.height * 124.5) / 128
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  })
  expect(visible).toBe(true)
  await view.evaluate((el) => {
    el.scrollLeft = 0
    el.scrollTop = 0
  })
  await page.getByRole('button', { name: '定位目标', exact: true }).click()
  await expect.poll(async () => view.evaluate((el) => el.scrollLeft)).toBeGreaterThan(1500)
})

test('16x zoom on a high density display keeps a bounded backing image and readable symbols', async ({
  browser,
}) => {
  const context = await browser.newContext({
    deviceScaleFactor: 3,
    viewport: { width: 1280, height: 900 },
  })
  const page = await context.newPage()
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.fillText
    const seen = { count: 0, largestFont: 0 }
    Object.assign(window, { navigationSymbols: seen })
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (args[0] === '1') {
        seen.count++
        seen.largestFont = Math.max(
          seen.largestFont,
          Number(this.font.match(/([\d.]+)px/)?.[1] ?? 0),
        )
      }
      return original.apply(this, args)
    }
  })
  await mountCanvas(page, { size: 128, zoom: 16, crafting: true })
  const dimensions = await page.locator('canvas:visible').evaluate((canvas: HTMLCanvasElement) => ({
    width: canvas.width,
    height: canvas.height,
    cell: canvas.getBoundingClientRect().width / 128,
  }))
  expect(dimensions.width).toBeLessThanOrEqual(8192)
  expect(dimensions.height).toBeLessThanOrEqual(8192)
  expect(dimensions.width * dimensions.height).toBeLessThanOrEqual(16 * 1024 * 1024)
  expect(dimensions.cell).toBeGreaterThan(20)
  const symbols = await page.evaluate(
    () =>
      (window as unknown as { navigationSymbols: { count: number; largestFont: number } })
        .navigationSymbols,
  )
  expect(symbols.count).toBeGreaterThanOrEqual(128 * 128)
  expect(symbols.largestFont).toBeGreaterThan(10)
  await context.close()
})

test('keyboard drawing keeps the active cell visible after moving beyond the viewport', async ({
  page,
}) => {
  await mountCanvas(page, { size: 128, zoom: 8 })
  const canvas = page.locator('canvas:visible')
  await canvas.focus()
  for (let step = 0; step < 30; step++) await canvas.press('ArrowRight')
  await expect(canvas).toHaveAccessibleName(/当前第1行第31列/)
  await expect
    .poll(async () => page.locator('.canvas-viewport:visible').evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(200)
  await canvas.press('Space')
  expect(await state(page)).toMatchObject({ painted: 1, commits: 1 })
})
