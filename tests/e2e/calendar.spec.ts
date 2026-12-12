import type { Locator, Page } from '@playwright/test'

import { E2E_DATA } from './data'
import { test, expect } from './fixtures'
import { touchPointerGesture, type TouchPointerGesture } from './touch-helpers'

const LONG_TITLE = '架空の長い予定タイトル・表示省略を確認するための打ち合わせ'

async function openCalendar(page: Page) {
  await page.getByRole('navigation', { name: '表示切り替え' }).getByRole('radio', { name: '予定', exact: true }).tap()
  await page.getByRole('radiogroup', { name: '予定の表示方法' }).getByRole('radio', { name: 'カレンダー', exact: true }).tap()
  await expect(page.locator('#cal-grid')).toHaveAttribute('data-month', '2026-12')
}

async function rectangle(locator: Locator) {
  return locator.evaluate((element) => {
    const box = element.getBoundingClientRect()
    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height }
  })
}

test('seven calendar columns and connected multi-day bands fit the mobile viewport', async ({ page }, testInfo) => {
  await openCalendar(page)
  const grid = page.locator('#cal-grid')
  const cells = grid.locator('.cal-cell')
  await expect(cells).toHaveCount(35)
  await expect(page.locator('.cal-head > span')).toHaveCount(7)

  const firstWeek = await cells.evaluateAll((elements) => elements.slice(0, 7).map((element) => {
    const box = element.getBoundingClientRect()
    return { left: box.left, right: box.right, top: box.top, width: box.width }
  }))
  for (const [index, cell] of firstWeek.entries()) {
    expect(cell.width).toBeGreaterThan(40)
    expect(Math.abs(cell.top - firstWeek[0].top)).toBeLessThan(1)
    expect(Math.abs(cell.width - firstWeek[0].width)).toBeLessThan(1)
    if (index > 0) expect(cell.left - firstWeek[index - 1].right).toBeCloseTo(1, 0)
  }
  const bounds = await rectangle(grid)
  expect(bounds.left).toBeGreaterThanOrEqual(-1)
  expect(bounds.right).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }))
  expect(widths.scroll).toBeLessThanOrEqual(widths.viewport + 1)
  const days = await cells.evaluateAll((elements) => elements.map((element) => element.getAttribute('data-day')))
  expect(new Set(days).size).toBe(35)

  const spans = grid.locator('[data-range-plan="week-trip"]')
  await expect(spans).toHaveCount(2)
  const ranges = [
    { start: '2026-12-11', end: '2026-12-12', startCap: true, endCap: false },
    { start: '2026-12-13', end: '2026-12-14', startCap: false, endCap: true },
  ]
  for (const range of ranges) {
    const band = grid.locator(`[data-range-plan="week-trip"][data-range-start="${range.start}"]`)
    await expect(band).toHaveAttribute('data-range-end', range.end)
    const bandBox = await rectangle(band)
    const first = await rectangle(grid.locator(`[data-day="${range.start}"]`))
    const last = await rectangle(grid.locator(`[data-day="${range.end}"]`))
    expect(Math.abs(bandBox.left - first.left)).toBeLessThanOrEqual(2)
    expect(Math.abs(bandBox.right - last.right)).toBeLessThanOrEqual(2)
    expect(bandBox.top).toBeGreaterThan(first.top)
    expect(bandBox.bottom).toBeLessThanOrEqual(first.bottom)
    expect(await band.evaluate((element) => element.classList.contains('cal-range-start'))).toBe(range.startCap)
    expect(await band.evaluate((element) => element.classList.contains('cal-range-end'))).toBe(range.endCap)
    const descriptionId = await band.getAttribute('id')
    expect((await grid.locator(`[data-day="${range.start}"]`).getAttribute('aria-describedby'))?.split(' ')).toContain(descriptionId)
  }

  const firstBand = grid.locator('[data-range-plan="week-trip"][data-range-start="2026-12-11"]')
  const single = grid.locator('[data-day="2026-12-11"] .cal-chip[title="ゆな・架空ランチ"]')
  expect((await rectangle(firstBand)).bottom).toBeLessThanOrEqual((await rectangle(single)).top + 1)
  await expect(grid.locator('[data-day="2027-01-01"] .cal-holiday')).toHaveText('元日')

  await testInfo.attach('calendar-layout', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
})

test('long titles are clipped in cells, preserved in details, and person filters stay consistent', async ({ page }) => {
  await openCalendar(page)
  const cell = page.locator('[data-day="2026-12-11"]')
  const title = cell.locator('.cal-chip[title="わたる・' + LONG_TITLE + '"] .cal-chip-title')
  await expect(title).toHaveText(LONG_TITLE)
  const clipping = await title.evaluate((element) => {
    const style = getComputedStyle(element)
    return { width: element.clientWidth, content: element.scrollWidth, overflow: style.overflowX, ellipsis: style.textOverflow }
  })
  expect(clipping.width).toBeGreaterThan(0)
  expect(clipping.content).toBeGreaterThan(clipping.width)
  expect(clipping.overflow).toBe('hidden')
  expect(clipping.ellipsis).toBe('ellipsis')

  await cell.tap()
  const detail = page.locator('#cal-detail')
  await expect(detail.locator('[data-plan]')).toHaveCount(3)
  await expect(detail.locator('[data-plan="long-plan"] .row-title')).toHaveText(LONG_TITLE)
  const tripRow = detail.locator('[data-plan="week-trip"]')
  await expect(tripRow.locator('.row-title')).toHaveCount(1)
  await expect(tripRow.locator('.row-title')).toHaveText('架空温泉旅行')
  const tripMemo = E2E_DATA.plans.find((plan) => plan.id === 'week-trip')!.memo!
  await expect(tripRow.locator('.row-sub').filter({ hasText: tripMemo })).toHaveCount(1)
  await expect(tripRow.locator('.row-sub').filter({ hasText: '12月11日' })).toHaveCount(1)

  await page.locator('#plan-filters [data-filter="wataru"]').tap()
  await expect(page.locator('#cal-grid [data-range-plan]')).toHaveCount(0)
  await expect(page.locator('#cal-grid .cal-chip')).toHaveCount(1)
  await expect(page.locator('#cal-grid .cal-chip')).toHaveAttribute('data-person', 'wataru')
  await expect(detail.locator('[data-plan]')).toHaveCount(1)
  await expect(detail.locator('[data-plan="long-plan"]')).toBeVisible()

  await page.locator('#plan-filters [data-filter="both"]').tap()
  await expect(page.locator('#cal-grid [data-range-plan="week-trip"]')).toHaveCount(2)
  await expect(page.locator('#cal-grid .cal-cell .cal-chip')).toHaveCount(0)
  await expect(detail.locator('[data-plan]')).toHaveCount(1)
  await expect(detail.locator('[data-plan="week-trip"]')).toBeVisible()

  await page.locator('#plan-filters [data-filter="all"]').tap()
  await expect(detail.locator('[data-plan]')).toHaveCount(3)
})

test('calendar footer navigation retains a month-spanning plan and updates both month labels', async ({ page }) => {
  await openCalendar(page)
  const grid = page.locator('#cal-grid')
  const range = grid.locator('[data-range-plan="month-trip"]')
  await expect(range).toHaveCount(1)
  await expect(range).toHaveAttribute('data-range-start', '2026-11-30')
  await expect(range).toHaveAttribute('data-range-end', '2026-12-02')
  await expect(grid.locator('[data-day="2026-11-30"]')).toHaveClass(/\bout\b/)

  await page.locator('#cal-prev-month').tap()
  await expect(grid).toHaveAttribute('data-month', '2026-11')
  await expect(page.locator('#month-label')).toHaveText('2026年11月')
  await expect(page.locator('#cal-month-label')).toHaveText('2026年11月')
  await expect(range).toHaveCount(1)
  await expect(range).toHaveAttribute('data-range-start', '2026-11-30')
  await expect(range).toHaveAttribute('data-range-end', '2026-12-02')
  await expect(grid.locator('[data-day="2026-11-30"]')).not.toHaveClass(/\bout\b/)
  await expect(grid.locator('[data-day="2026-12-02"]')).toHaveClass(/\bout\b/)

  await page.locator('#cal-next-month').tap()
  await expect(grid).toHaveAttribute('data-month', '2026-12')
  await expect(grid.locator('.cal-cell.sel')).toHaveAttribute('data-day', '2026-12-12')
  await page.locator('#cal-next-month').tap()
  await expect(grid).toHaveAttribute('data-month', '2027-01')
  await expect(page.locator('#month-label')).toHaveText('2027年1月')
  await expect(page.locator('#cal-month-label')).toHaveText('2027年1月')
  await expect(grid.locator('.cal-cell.sel')).toHaveAttribute('data-day', '2027-01-01')
  await expect(range).toHaveCount(0)
})

test('overlapping multi-day plans occupy separate lanes above single-day labels', async ({ page }) => {
  await openCalendar(page)
  await page.locator('#fab').tap()
  const dialog = page.getByRole('dialog', { name: '予定を追加' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('開始日', { exact: true }).fill('2026-12-10')
  await dialog.getByLabel('終了日（複数日のみ）', { exact: true }).fill('2026-12-13')
  const title = '架空の重なる出張'
  await dialog.getByLabel('予定', { exact: true }).fill(title)
  await dialog.locator('[data-pick="wataru"]').tap()
  await dialog.getByLabel('開始時刻（任意）', { exact: true }).fill('09:00')
  await dialog.locator('#p-save').tap()
  await expect(dialog).toBeHidden()

  const grid = page.locator('#cal-grid')
  const addedBands = grid.locator('.cal-range').filter({ hasText: title })
  await expect(addedBands).toHaveCount(2)
  const first = grid.locator('.cal-range[data-range-start="2026-12-10"]').filter({ hasText: title })
  const existing = grid.locator('[data-range-plan="week-trip"][data-range-start="2026-12-11"]')
  const firstBox = await rectangle(first)
  const existingBox = await rectangle(existing)
  // Their date ranges overlap horizontally; they must not overlap vertically,
  // including the first plan's start-time line below its colored band.
  expect(firstBox.right).toBeGreaterThan(existingBox.left)
  expect(firstBox.bottom).toBeLessThanOrEqual(existingBox.top + 1)
  await expect(first.locator('.cal-chip-time')).toHaveText('09:00')
  const single = grid.locator('[data-day="2026-12-11"] .cal-chip[title="ゆな・架空ランチ"]')
  expect(existingBox.bottom).toBeLessThanOrEqual((await rectangle(single)).top + 1)
  await expect(grid.locator('[data-day="2026-12-11"] .cal-more')).toHaveText('+1件')

  const continued = grid.locator('.cal-range[data-range-start="2026-12-13"]').filter({ hasText: title })
  const existingContinued = grid.locator('[data-range-plan="week-trip"][data-range-start="2026-12-13"]')
  expect((await rectangle(continued)).bottom).toBeLessThanOrEqual((await rectangle(existingContinued)).top + 1)
  await expect(continued.locator('.cal-chip-time')).toHaveCount(0)
  await grid.locator('[data-day="2026-12-11"]').tap()
  await expect(page.locator('#cal-detail [data-plan]')).toHaveCount(4)
  await expect(page.locator('#cal-detail .row-title').filter({ hasText: title })).toHaveCount(1)
})

test('diagonal touch-type PointerEvents move one month left and right', async ({ page }) => {
  await openCalendar(page)
  const grid = page.locator('#cal-grid')
  await touchPointerGesture(grid, { points: [{ x: -40, y: 25 }, { x: -80, y: 50 }, { x: -110, y: 65 }] })
  await expect(grid).toHaveAttribute('data-month', '2027-01')
  await expect(page.locator('#month-label')).toHaveText('2027年1月')
  await expect(page.locator('#cal-month-label')).toHaveText('2027年1月')

  await touchPointerGesture(grid, { points: [{ x: 40, y: -25 }, { x: 80, y: -50 }, { x: 110, y: -65 }] })
  await expect(grid).toHaveAttribute('data-month', '2026-12')
  await expect(page.locator('#month-label')).toHaveText('2026年12月')
  await expect(page.locator('#cal-month-label')).toHaveText('2026年12月')
})

test('short, vertical, interrupted, multi-touch and edge gestures leave the month unchanged', async ({ page }) => {
  await openCalendar(page)
  const grid = page.locator('#cal-grid')
  const cases: { name: string; gesture: TouchPointerGesture }[] = [
    { name: 'short movement', gesture: { points: [{ x: -25, y: 5 }, { x: -50, y: 10 }] } },
    { name: 'vertical scroll', gesture: { points: [{ x: -10, y: 40 }, { x: -20, y: 110 }] } },
    { name: 'mostly diagonal rather than horizontal', gesture: { points: [{ x: -35, y: 30 }, { x: -70, y: 65 }] } },
    { name: 'vertical start cannot become a horizontal swipe', gesture: { points: [{ x: -8, y: 30 }, { x: -110, y: 40 }] } },
    { name: 'pointer cancellation', gesture: { points: [{ x: -110, y: 60 }], cancel: true } },
    { name: 'second finger outside the calendar', gesture: { points: [{ x: -110, y: 60 }], secondContact: true } },
    { name: 'left screen edge reserved for browser navigation', gesture: { startX: 10, points: [{ x: 110, y: 50 }] } },
    { name: 'right screen edge reserved for browser navigation', gesture: { startX: page.viewportSize()!.width - 10, points: [{ x: -110, y: 50 }] } },
    { name: 'mouse drag is not a touch swipe', gesture: { points: [{ x: -110, y: 60 }], pointerType: 'mouse' } },
  ]
  for (const { name, gesture } of cases) {
    await test.step(name, async () => {
      await touchPointerGesture(grid, gesture)
      await expect(grid).toHaveAttribute('data-month', '2026-12')
      await expect(grid.locator('.cal-cell.sel')).toHaveAttribute('data-day', '2026-12-12')
    })
  }
})

test('a compatibility click after a swipe is ignored and a subsequent real tap selects a day', async ({ page }) => {
  await openCalendar(page)
  const grid = page.locator('#cal-grid')
  await touchPointerGesture(grid, { points: [{ x: -55, y: 30 }, { x: -110, y: 60 }] })
  await expect(grid).toHaveAttribute('data-month', '2027-01')
  const target = grid.locator('[data-day="2027-01-15"]')
  await target.dispatchEvent('click', { detail: 1, bubbles: true, cancelable: true })
  await expect(grid.locator('.cal-cell.sel')).toHaveAttribute('data-day', '2027-01-01')
  await target.tap()
  await expect(grid.locator('.cal-cell.sel')).toHaveAttribute('data-day', '2027-01-15')
  await expect(page.locator('#cal-detail .day-head')).toHaveText('1月15日（金）')
})
