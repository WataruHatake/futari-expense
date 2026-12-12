import { test, expect } from './fixtures'
import {
  attachScreenshot,
  expectDialogFits,
  expectNavigationLabelsFit,
  expectNoHorizontalOverflow,
  expectReachable,
  expectWithinViewport,
  navigation,
  selectTab,
  surfaceColors,
} from './ui-helpers'

test('下部ナビの全タブ・ラベル・追加ボタンが収まり、スクロール後も操作できる', async ({ page }, testInfo) => {
  const hasWebGL2 = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    const supported = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return supported
  })
  if (hasWebGL2) {
    await expect.poll(() => page.locator('.monthbar [data-glass-ready]').count(), {
      message: 'When WebGL2 is available, the real Liquid Glass engine must paint its first frame',
    }).toBeGreaterThan(0)
  } else {
    testInfo.annotations.push({ type: 'coverage', description: 'Native WebGL2 unavailable on this host: CSS fallback path only.' })
    await expect(page.locator('[data-glass-ready]')).toHaveCount(0)
  }
  const tabs = [
    ['支出', 'expenses'], ['予定', 'plans'], ['分析', 'analysis'], ['設定', 'settings'],
  ] as const
  for (const [name, id] of tabs) {
    await selectTab(page, name)
    await expect(page.locator(`#panel-${id}`)).toBeVisible()
    await expect(page.locator('.panel')).toHaveCount(1)
    await expectNoHorizontalOverflow(page)
    await expectWithinViewport(navigation(page))
    await expectNavigationLabelsFit(page)
    if (id === 'expenses' || id === 'plans') {
      await expectReachable(page.locator('#fab'))
      await expect(page.locator('#fab')).toHaveAccessibleName(id === 'expenses' ? '支出を追加' : '予定を追加')
    } else {
      await expect(page.locator('#fab')).toHaveCount(0)
    }
  }

  const before = await navigation(page).boundingBox()
  await page.locator('#btn-logout').scrollIntoViewIfNeeded()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await expectReachable(page.locator('#btn-logout'))
  const after = await navigation(page).boundingBox()
  expect(Math.abs(after!.y - before!.y), 'The dock stays fixed during document scrolling').toBeLessThanOrEqual(1)
  const lastAction = await page.locator('#btn-logout').boundingBox()
  expect(lastAction!.y + lastAction!.height, 'Last content can be scrolled above the dock').toBeLessThanOrEqual(after!.y + 1)
  await attachScreenshot(page, testInfo, 'settings-and-fixed-navigation')
  await selectTab(page, '支出')
  await expect(page.locator('#panel-expenses')).toBeVisible()
})

test('端末のライト・ダーク変更と明示設定、テーマの保存・再読み込みを反映する', async ({ page }, testInfo) => {
  const initialScheme = testInfo.project.use.colorScheme as 'light' | 'dark'
  const opposite = initialScheme === 'light' ? 'dark' : 'light'
  await expect(page.locator('html')).toHaveAttribute('data-color-scheme', initialScheme)
  const initialColors = await surfaceColors(page.locator('body'))
  await page.emulateMedia({ colorScheme: opposite })
  await expect(page.locator('html')).toHaveAttribute('data-color-scheme', opposite)
  await expect.poll(async () => (await surfaceColors(page.locator('body'))).background).not.toEqual(initialColors.background)

  await selectTab(page, '設定')
  const modes = page.getByRole('radiogroup', { name: '表示モード' })
  await modes.getByRole('radio', { name: 'ライト', exact: true }).tap()
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'light')
  await expect(modes.getByRole('radio', { name: 'ライト', exact: true })).toBeChecked()

  await modes.getByRole('radio', { name: 'ダーク', exact: true }).tap()
  await page.locator('#palette-picker summary').tap()
  await page.locator('label[for="palette-violet-dream"], label.palette-option[data-palette="violet-dream"]').tap()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'violet-dream-dark')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expectNavigationLabelsFit(page)
  await page.reload()
  await expect(page.locator('#screen-app')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'violet-dream-dark')

  await selectTab(page, '設定')
  await expect(modes.getByRole('radio', { name: 'ダーク', exact: true })).toBeChecked()
  await modes.getByRole('radio', { name: '端末に合わせる', exact: true }).tap()
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'violet-dream-light')
  await expectNoHorizontalOverflow(page)
  await attachScreenshot(page, testInfo, 'persisted-palette-and-automatic-theme')
})

test('支出ダイアログは背景を操作させず、入力・内部スクロール・保存・キャンセルができる', async ({ page }, testInfo) => {
  const planTab = navigation(page).getByRole('radio', { name: '予定', exact: true })
  const tabBox = await planTab.boundingBox()
  await page.locator('#fab').tap()
  const dialog = await expectDialogFits(page)
  await expect(dialog).toHaveAccessibleName('支出を追加')
  await expect(dialog).toHaveAttribute('aria-modal', 'true')
  // A real focus attempt on the background must remain within the modal.
  await page.locator('nav button').nth(1).evaluate((element) => (element as HTMLElement).focus())
  await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Tab')
  await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true)

  await page.getByLabel('タイトル（任意）', { exact: true }).fill('架空WebKitカフェ代')
  await page.getByLabel('金額', { exact: true }).fill('0')
  await expectReachable(page.locator('#f-save'))
  await page.locator('#f-save').tap()
  await expect(page.locator('#f-error')).toContainText('金額は1円以上')
  await page.getByLabel('金額', { exact: true }).fill('2400')
  await page.getByLabel('メモ（任意）', { exact: true }).fill('架空データのみ・ブラウザのメモリに保存')
  await expectReachable(page.locator('#f-save'))
  await expectDialogFits(page)
  await attachScreenshot(page, testInfo, 'expense-dialog-scroll-and-actions')
  await page.locator('#f-save').tap()
  await expect(dialog).toHaveCount(0)
  const saved = page.locator('[data-expense]').filter({ hasText: '架空WebKitカフェ代' })
  await expect(saved).toHaveCount(1)
  await expect(saved).toContainText('2,400')

  await saved.tap()
  await page.locator('#f-delete').tap()
  await expect(page.locator('#f-delete')).toContainText('本当に削除しますか')
  await expectDialogFits(page)
  await expectReachable(page.locator('#f-delete'))
  await page.locator('#f-cancel').tap()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(saved).toHaveCount(1)

  await page.locator('#fab').tap()
  await page.getByLabel('タイトル（任意）', { exact: true }).fill('キャンセルした架空支出')
  await page.locator('#f-cancel').tap()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('[data-expense]').filter({ hasText: 'キャンセルした架空支出' })).toHaveCount(0)

  await page.locator('#fab').tap()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.locator('#fab').tap()
  await expect(page.getByRole('dialog')).toBeVisible()
  // An outside tap may dismiss the modal, but may not activate the navigation behind it.
  await page.touchscreen.tap(tabBox!.x + tabBox!.width / 2, tabBox!.y + tabBox!.height / 2)
  await expect(page.locator('#panel-expenses')).toBeVisible()
  await expect(page.locator('#panel-plans')).toHaveCount(0)
})

test('予定ダイアログで複数日・仮予算を保存して再編集でき、削除確認も狭い幅に収まる', async ({ page }, testInfo) => {
  await selectTab(page, '予定')
  await page.locator('#fab').tap()
  await expectDialogFits(page)
  await page.getByLabel('開始日', { exact: true }).fill('2026-12-18')
  await page.getByLabel('終了日（複数日のみ）', { exact: true }).fill('2026-12-17')
  await page.getByLabel('予定', { exact: true }).fill('架空WebKit小旅行')
  await page.locator('#p-save').tap()
  await expect(page.locator('#p-error')).toContainText('終了日は開始日以降')
  await page.getByLabel('終了日（複数日のみ）', { exact: true }).fill('2026-12-20')
  await page.getByLabel('仮予算（予定全体・任意）', { exact: true }).fill('12000')
  await page.getByLabel('メモ（任意）', { exact: true }).fill('実在しない旅行のテスト記録')
  await expectReachable(page.locator('#p-save'))
  await expectDialogFits(page)
  await page.locator('#p-save').tap()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const row = page.locator('#plan-list [data-plan]').filter({ hasText: '架空WebKit小旅行' })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('12,000')
  await row.tap()
  await expect(page.getByRole('dialog')).toHaveAccessibleName('予定を編集')
  await expect(page.getByLabel('開始日', { exact: true })).toHaveValue('2026-12-18')
  await expect(page.getByLabel('終了日（複数日のみ）', { exact: true })).toHaveValue('2026-12-20')
  await expect(page.getByLabel('仮予算（予定全体・任意）', { exact: true })).toHaveValue('12000')
  await page.locator('#p-delete').tap()
  await expect(page.locator('#p-delete')).toContainText('本当に削除しますか')
  await expectDialogFits(page)
  await expectReachable(page.locator('#p-delete'))
  await attachScreenshot(page, testInfo, 'plan-dialog-delete-confirmation')
  await page.locator('#p-delete').tap()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(row).toHaveCount(0)
})
