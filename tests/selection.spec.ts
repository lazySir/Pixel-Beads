import { expect, test, type Page } from '@playwright/test'

async function mountSelection(page: Page, preview = false) {
  await page.goto('/')
  await page.evaluate(async (preview) => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js')
    const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { BeadCanvas } = await import('/src/components/BeadCanvas.tsx')
    document.querySelector<HTMLElement>('#root')!.style.display = 'none'
    const host = document.createElement('div')
    host.style.cssText = 'width:380px;max-width:100%;margin:20px auto'
    document.body.append(host)
    const initial = {
      id: 'selection-fixture',
      name: '选区测试',
      width: 8,
      height: 8,
      cells: Array(64).fill(null),
      palette: [{ id: 'R', name: '红色', hex: '#FF0000' }],
      paletteId: 'custom',
      createdAt: '2026-12-03T00:00:00.000Z',
      updatedAt: '2026-12-03T00:00:00.000Z',
      completed: [],
      beadSize: 5,
    }
    function Harness() {
      const [project, setProject] = React.useState(initial)
      const [selection, setSelection] = React.useState({ x: 6, y: 6, width: 2, height: 2 })
      const [selectionChanges, setSelectionChanges] = React.useState(0)
      const [paste, setPaste] = React.useState(preview)
      const [origin, setOrigin] = React.useState({ x: 6, y: 6 })
      const [zoom, setZoom] = React.useState(1)
      const [commits, setCommits] = React.useState(0)
      const [positions, setPositions] = React.useState(0)
      const [blocked, setBlocked] = React.useState(false)
      const [target, setTarget] = React.useState(undefined)
      const [shown, setShown] = React.useState(true)
      const cells = [...project.cells]
      for (let y = origin.y; y < origin.y + 3; y++)
        for (let x = origin.x; x < origin.x + 3; x++)
          if (x >= 0 && x < 8 && y >= 0 && y < 8) cells[y * 8 + x] = 'R'
      const candidate = { ...project, cells }
      return React.createElement(
        'div',
        {
          onKeyDownCapture: (event) => {
            if (blocked) event.preventDefault()
            if (event.key === 'Escape') {
              event.preventDefault()
              setPaste(false)
            }
          },
        },
        React.createElement(
          'output',
          {
            'data-testid': 'selection-state',
            style: { display: 'block', overflowWrap: 'anywhere' },
          },
          JSON.stringify({
            selection,
            selectionChanges,
            paste,
            origin,
            positions,
            zoom,
            commits,
            painted: project.cells.filter(Boolean).length,
          }),
        ),
        React.createElement('button', { onClick: () => setBlocked(true) }, '阻止按键'),
        React.createElement(
          'button',
          { onClick: () => setTarget({ index: 19, token: Date.now(), focus: true }) },
          '聚焦定位',
        ),
        React.createElement(
          'button',
          {
            onClick: () => {
              setShown(false)
              setTarget({ index: 37, token: Date.now(), focus: true })
            },
          },
          '隐藏后定位',
        ),
        React.createElement('button', { onClick: () => setShown(true) }, '显示画布'),
        React.createElement(
          'div',
          { style: { display: shown ? 'block' : 'none' } },
          React.createElement(BeadCanvas, {
            project,
            tool: 'select',
            color: 'R',
            mode: 'pixels',
            grid: true,
            boards: true,
            zoom,
            brush: 1,
            mirror: false,
            crafting: false,
            focusColor: null,
            navigationTarget: target,
            selection,
            pastePreview: paste ? candidate : null,
            pasteOrigin: paste ? origin : undefined,
            pasteSize: paste ? { width: 3, height: 3 } : null,
            onZoom: setZoom,
            onSelectionChange: (rect) => {
              setSelection(rect)
              setSelectionChanges((n) => n + 1)
            },
            onPastePosition: (x, y) => {
              setOrigin({ x, y })
              setPositions((n) => n + 1)
            },
            onPasteCommit: () => {
              setProject(candidate)
              setCommits((n) => n + 1)
              setPaste(false)
            },
            onChange: (next) => {
              setProject({ ...project, ...next })
              setCommits((n) => n + 1)
            },
            onPick: () => {},
            onComplete: () => {},
            onHover: () => {},
          }),
        ),
      )
    }
    ReactDOM.createRoot(host, { identifierPrefix: 'selection-harness-' }).render(
      React.createElement(Harness),
    )
  }, preview)
  await expect(page.getByTestId('selection-state')).toBeVisible()
}

async function state(page: Page) {
  return JSON.parse((await page.getByTestId('selection-state').textContent())!)
}

async function point(page: Page, x: number, y: number) {
  const box = await page.locator('canvas:visible').boundingBox()
  return { x: box!.x + ((x + 0.5) * box!.width) / 8, y: box!.y + ((y + 0.5) * box!.height) / 8 }
}

test('reverse drag selects the filled rectangle once on release without painting', async ({
  page,
}) => {
  await mountSelection(page)
  const start = await point(page, 4, 3)
  const end = await point(page, 1, 1)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 3 })
  expect(await state(page)).toMatchObject({ selectionChanges: 0, commits: 0 })
  await page.mouse.up()
  expect(await state(page)).toMatchObject({
    selection: { x: 1, y: 1, width: 4, height: 3 },
    selectionChanges: 1,
    painted: 0,
    commits: 0,
  })
  await expect(page.getByTestId('selection-outline')).toBeVisible()
})

test('Shift arrows extend an anchored selection and modified keys never paint', async ({
  page,
}) => {
  await mountSelection(page)
  const canvas = page.locator('canvas:visible')
  await canvas.focus()
  await canvas.press('Shift+ArrowRight')
  await canvas.press('Shift+ArrowDown')
  expect(await state(page)).toMatchObject({ selection: { x: 0, y: 0, width: 2, height: 2 } })
  await canvas.press('ArrowRight')
  await expect(canvas).toHaveAccessibleName(/当前第2行第3列/)
  await canvas.press('Shift+ArrowDown')
  expect(await state(page)).toMatchObject({ selection: { x: 2, y: 1, width: 1, height: 2 } })
  await canvas.press('Control+Enter')
  await canvas.press('Meta+Enter')
  await canvas.press('Space')
  expect((await state(page)).commits).toBe(0)
  const beforeBlockedKey = (await state(page)).selection
  await page.getByRole('button', { name: '阻止按键' }).click()
  await canvas.focus()
  await canvas.press('Shift+ArrowDown')
  expect((await state(page)).selection).toEqual(beforeBlockedKey)
})

test('pointer cancellation and a second touch preserve the previous selection', async ({
  page,
}) => {
  await mountSelection(page)
  const canvas = page.locator('canvas:visible')
  const client = await page.context().newCDPSession(page)
  const a = await point(page, 2, 2)
  const b = await point(page, 4, 3)
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ ...a, id: 1 }],
  })
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ ...b, id: 1 }],
  })
  await canvas.dispatchEvent('pointerup', { pointerId: 999, pointerType: 'touch' })
  await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  expect((await state(page)).selectionChanges).toBe(0)
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ ...a, id: 2 }],
  })
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { ...a, id: 2 },
      { ...b, id: 3 },
    ],
  })
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      { x: a.x - 20, y: a.y, id: 2 },
      { x: b.x + 20, y: b.y, id: 3 },
    ],
  })
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  expect(await state(page)).toMatchObject({
    selectionChanges: 0,
    selection: { x: 6, y: 6, width: 2, height: 2 },
    commits: 0,
  })
})

test('paste clicks only position, arrows can go outside, and Enter commits once', async ({
  page,
}) => {
  await mountSelection(page, true)
  const canvas = page.locator('canvas:visible')
  await expect(page.getByTestId('paste-outline')).toBeVisible()
  await expect(canvas).toHaveAccessibleName(/越界5格/)
  await page
    .locator('.canvas-viewport:visible')
    .screenshot({ path: 'test-results-files-12/paste-preview-desktop.png' })
  const target = await point(page, 0, 0)
  await page.mouse.click(target.x, target.y)
  expect(await state(page)).toMatchObject({
    origin: { x: 0, y: 0 },
    commits: 0,
    painted: 0,
    positions: 1,
  })
  await canvas.press('ArrowLeft')
  await canvas.press('ArrowUp')
  expect((await state(page)).origin).toEqual({ x: -1, y: -1 })
  await expect(canvas).toHaveAccessibleName(/越界5格/)
  await canvas.press('Space')
  expect((await state(page)).commits).toBe(0)
  await canvas.press('Enter')
  expect(await state(page)).toMatchObject({ paste: false, commits: 1, painted: 4 })
  await expect(page.getByTestId('paste-outline')).toHaveCount(0)
})

test('Escape cancels a paste and pinching does not reposition or commit it', async ({ page }) => {
  await mountSelection(page, true)
  const client = await page.context().newCDPSession(page)
  const a = await point(page, 2, 2)
  const b = await point(page, 4, 3)
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ ...a, id: 1 }],
  })
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { ...a, id: 1 },
      { ...b, id: 2 },
    ],
  })
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  expect(await state(page)).toMatchObject({ origin: { x: 6, y: 6 }, positions: 0, commits: 0 })
  await page.locator('canvas:visible').press('Escape')
  expect(await state(page)).toMatchObject({ paste: false, commits: 0, painted: 0 })
})

test('navigation focuses once and waits for a hidden canvas to become visible', async ({
  page,
}) => {
  await mountSelection(page)
  const canvas = page.locator('canvas:visible')
  await page.getByRole('button', { name: '聚焦定位' }).click()
  await expect(canvas).toBeFocused()
  await expect(canvas).toHaveAccessibleName(/当前第3行第4列/)
  const button = page.getByRole('button', { name: '显示画布' })
  await button.focus()
  await page.evaluate(async () => {
    document.querySelector<HTMLElement>(
      '[data-testid="selection-state"]',
    )!.parentElement!.parentElement!.style.width = '350px'
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await expect(button).toBeFocused()
  await page.getByRole('button', { name: '隐藏后定位' }).click()
  await expect(page.getByRole('button', { name: '隐藏后定位' })).toBeFocused()
  await button.click()
  await expect(canvas).toBeFocused()
  await expect(canvas).toHaveAccessibleName(/当前第5行第6列/)
})

test('mobile tap positions a visible clipped preview without changing the pattern', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  const page = await context.newPage()
  await mountSelection(page, true)
  const target = await point(page, 7, 7)
  await page.touchscreen.tap(target.x, target.y)
  expect(await state(page)).toMatchObject({
    origin: { x: 7, y: 7 },
    positions: 1,
    commits: 0,
    painted: 0,
  })
  await expect(page.locator('canvas:visible')).toHaveAccessibleName(/越界8格/)
  await expect(page.getByTestId('paste-outline')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page
    .locator('.canvas-viewport:visible')
    .screenshot({ path: 'test-results-files-12/paste-preview-mobile.png' })
  await context.close()
})
