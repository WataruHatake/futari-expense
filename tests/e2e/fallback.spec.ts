import { test, expect } from './fixtures'
import {
  attachScreenshot,
  expectDialogFits,
  expectNavigationLabelsFit,
  expectNoHorizontalOverflow,
  expectReachable,
  selectTab,
  surfaceColors,
} from './ui-helpers'

test.use({ disableWebGL2: true })

test('WebGL2非対応でもCSSの代替表示で予定・ナビ・ダイアログを操作できる', async ({ page }, testInfo) => {
  // Check this before our own probe: the app must have attempted its real capability path.
  expect(await page.evaluate(() => window.__e2eWebGL2Calls)).toBeGreaterThan(0)
  expect(await page.evaluate(() => document.createElement('canvas').getContext('webgl2'))).toBeNull()
  expect(await page.evaluate(() => !!document.createElement('canvas').getContext('2d'))).toBe(true)
  expect(await page.locator('[data-glass-host]').count()).toBeGreaterThan(0)
  await expect(page.locator('[data-glass-ready]')).toHaveCount(0)
  const dock = await surfaceColors(page.locator('.glass-dock-tabs'))
  expect(dock.background[3], 'The fallback dock retains a painted background').toBeGreaterThan(0)
  expect(dock.blur).not.toBe('none')
  await expectNavigationLabelsFit(page)

  await selectTab(page, '予定')
  await page.getByRole('radio', { name: 'カレンダー', exact: true }).tap()
  await expect(page.locator('.cal-range[data-range-plan="week-trip"]')).toHaveCount(2)
  await expectNoHorizontalOverflow(page)
  await page.locator('#fab').tap()
  const dialog = await expectDialogFits(page)
  const pane = await surfaceColors(dialog)
  expect(pane.background[3], 'The fallback dialog retains its surface without a GPU canvas').toBeGreaterThan(0)
  expect(pane.foreground).not.toEqual(pane.background)
  expect(pane.blur).not.toBe('none')
  await expect(page.locator('[data-glass-ready]')).toHaveCount(0)
  await page.getByLabel('予定', { exact: true }).fill('架空CSSフォールバック予定')
  await expectReachable(page.locator('#p-save'))
  await attachScreenshot(page, testInfo, 'webgl2-disabled-css-dialog')
  await page.locator('#p-save').tap()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('[data-plan]').filter({ hasText: '架空CSSフォールバック予定' }).first()).toBeVisible()
  await selectTab(page, '分析')
  await expect(page.getByRole('img', { name: 'カテゴリ別支出の円グラフ' })).toBeVisible()
  await selectTab(page, '設定')
  await expect(page.locator('#set-user')).toContainText('@example.test')
  await expectNoHorizontalOverflow(page)
})
