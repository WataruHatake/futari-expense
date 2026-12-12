import type { Locator, Page, TestInfo } from '@playwright/test'

import { expect } from './fixtures'

export function navigation(page: Page) {
  return page.getByRole('navigation', { name: '表示切り替え' })
}

export async function selectTab(page: Page, name: '支出' | '予定' | '分析' | '設定') {
  const item = navigation(page).getByRole('radio', { name, exact: true })
  await item.tap()
  await expect(item).toBeChecked()
}

export async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => Math.max(
    document.documentElement.scrollWidth,
    document.body.scrollWidth,
  ) - window.innerWidth), { message: 'The document must fit the mobile viewport' }).toBeLessThanOrEqual(1)
}

export async function expectWithinViewport(locator: Locator) {
  await expect(locator).toBeVisible()
  await expect.poll(() => locator.evaluate((element) => {
    const box = element.getBoundingClientRect()
    return box.left >= -1 && box.top >= -1 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1
  }), { message: 'The control must remain within the visible viewport' }).toBe(true)
}

/** Check the contents too: a flex button can fit while its icon/text overlaps its neighbour. */
export async function expectNavigationLabelsFit(page: Page) {
  const buttons = navigation(page).getByRole('radio')
  await expect(buttons).toHaveCount(4)
  await expect.poll(() => buttons.evaluateAll((items) => items.flatMap((item) => {
    const box = item.getBoundingClientRect()
    const contentSpans = Array.from(item.querySelectorAll(':scope > span.relative'))
    if (contentSpans.length !== 2) return [`${item.textContent}: expected both an icon and a label to be measured`]
    return contentSpans.flatMap((child) => {
      const content = child.getBoundingClientRect()
      return content.left < box.left - 1 || content.right > box.right + 1
        ? [`${item.textContent}: child ${content.left.toFixed(1)}..${content.right.toFixed(1)}, button ${box.left.toFixed(1)}..${box.right.toFixed(1)}`]
        : []
    })
  })), { message: 'Each navigation icon and label must fit in its own tap target' }).toEqual([])
}

export async function expectDialogFits(page: Page) {
  const dialog = page.getByRole('dialog')
  await expectWithinViewport(dialog)
  await expect.poll(() => page.locator('#sheet').evaluate((element) =>
    element.scrollWidth - element.clientWidth,
  ), { message: 'Dialog contents must not require horizontal scrolling' }).toBeLessThanOrEqual(1)
  return dialog
}

export async function expectReachable(locator: Locator) {
  await locator.scrollIntoViewIfNeeded()
  await expectWithinViewport(locator)
  await expect.poll(() => locator.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return hit !== null && (hit === element || element.contains(hit))
  }), { message: 'The action must be reachable without a dock/overlay covering it' }).toBe(true)
}

export async function attachScreenshot(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, {
    body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
    contentType: 'image/png',
  })
}

export async function surfaceColors(locator: Locator) {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d')!
    const rgba = (color: string) => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      return Array.from(context.getImageData(0, 0, 1, 1).data)
    }
    return { background: rgba(style.backgroundColor), foreground: rgba(style.color), blur: style.backdropFilter }
  })
}
