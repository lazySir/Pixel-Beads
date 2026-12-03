import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

async function createBlank(page: Page, size: number) {
  await page.getByRole('button', { name: '新建空白图纸', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '一张空白，无限可能' })
  await dialog.getByLabel('正方形画布尺寸').selectOption(String(size))
  await dialog.getByRole('button', { name: '创建图纸', exact: true }).click()
  await expect(dialog).not.toBeVisible()
}

test('a full gallery preserves the active work and reports the failed project switch', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.canvas-meta')).toContainText('已自动保存')
  const activeName = await page.getByRole('textbox', { name: '作品名称', exact: true }).inputValue()
  const activeCount = await page.getByTestId('bead-count').innerText()

  // Fail only the gallery write: successful draft saving must not conceal this failure.
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'pixel-beads:projects:v1')
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      setItem.call(this, key, value)
    }
  })
  await page.getByTitle('使用奶油小兔模板').click()

  const notice = page.getByRole('status').filter({ hasText: '本地保存失败' })
  await expect(notice).toBeVisible()
  await expect(page.locator('.toast')).not.toContainText('已打开')
  await expect(page.getByRole('textbox', { name: '作品名称', exact: true })).toHaveValue(activeName)
  await expect(page.getByTestId('bead-count')).toHaveText(activeCount)
  await page.reload()
  await expect(page.getByRole('textbox', { name: '作品名称', exact: true })).toHaveValue(activeName)
  await expect(page.getByTestId('bead-count')).toHaveText(activeCount)
})

test('creating a smaller project resets the keyboard cursor to a drawable cell', async ({
  page,
}) => {
  await page.goto('/')
  await createBlank(page, 32)
  const canvas = page.getByTestId('bead-canvas')
  await canvas.focus()
  for (let index = 0; index < 31; index++) {
    await canvas.press('ArrowDown')
    await canvas.press('ArrowRight')
  }
  await expect(canvas).toHaveAttribute('aria-label', /当前第32行第32列/)

  await createBlank(page, 16)
  await canvas.focus()
  await expect(canvas).toHaveAttribute('aria-label', /16乘16格.*当前第1行第1列/)
  await canvas.press('Space')
  await expect(page.getByTestId('bead-count')).toHaveText('1')
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.getByTestId('bead-count')).toHaveText('0')
})

test('the named creation dialog contains keyboard focus and Escape returns it to the opener', async ({
  page,
}) => {
  await page.goto('/')
  const opener = page.getByRole('button', { name: '新建空白图纸', exact: true })
  await opener.click()
  const dialog = page.getByRole('dialog', { name: '一张空白，无限可能' })
  await expect(dialog).toBeVisible()
  await expect
    .poll(() => dialog.evaluate((element) => element.contains(document.activeElement)))
    .toBe(true)

  for (let index = 0; index < 8; index++) {
    await page.keyboard.press('Tab')
    await expect
      .poll(() => dialog.evaluate((element) => element.contains(document.activeElement)))
      .toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(opener).toBeFocused()
})

for (const viewport of [
  { width: 1440, height: 1050 },
  { width: 390, height: 844 },
]) {
  test(`100% canvas fits horizontally and vertically at ${viewport.width} × ${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto('/')
    const canvas = page.getByTestId('bead-canvas')
    await expect(canvas).toBeVisible()
    await expect(page.locator('.zoom-controls > span')).toHaveText('100%')

    const expectFit = async () => {
      await expect
        .poll(() =>
          canvas.evaluate((element) => {
            const area = element.closest('.canvas-viewport') as HTMLElement
            const board = element.getBoundingClientRect()
            const bounds = area.getBoundingClientRect()
            return {
              horizontalOverflow: area.scrollWidth > area.clientWidth + 1,
              verticalOverflow: area.scrollHeight > area.clientHeight + 1,
              boardInside:
                board.left >= bounds.left &&
                board.top >= bounds.top &&
                board.right <= bounds.right + 1 &&
                board.bottom <= bounds.bottom + 1,
            }
          }),
        )
        .toEqual({ horizontalOverflow: false, verticalOverflow: false, boardInside: true })
    }

    await expectFit()
    await createBlank(page, 128)
    await expect(canvas).toHaveAttribute('aria-label', /128乘128格/)
    await expectFit()
    await page.getByRole('button', { name: '开始拼豆', exact: true }).click()
    await expect(page.locator('.craft-banner')).toBeVisible()
    await expectFit()
  })
}
