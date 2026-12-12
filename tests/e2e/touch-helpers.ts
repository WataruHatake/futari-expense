import type { Locator } from '@playwright/test'

type Point = { x: number; y: number }

export interface TouchPointerGesture {
  /** Displacements from the first contact, in CSS pixels. */
  points: Point[]
  startX?: number
  cancel?: boolean
  secondContact?: boolean
  pointerType?: 'touch' | 'mouse'
}

/**
 * Exercise the calendar's DOM pointer listeners using touch-type PointerEvents.
 * These events are synthetic (isTrusted=false): they verify the app's gesture
 * decisions, not iOS scrolling, browser-edge navigation or hardware touch input.
 */
export async function touchPointerGesture(grid: Locator, gesture: TouchPointerGesture) {
  await grid.evaluate((element) => element.scrollIntoView({ block: 'start' }))
  await grid.evaluate(async (element, options) => {
    const box = element.getBoundingClientRect()
    const finalX = options.points.at(-1)!.x
    const startX = options.startX ?? box.left + box.width * (finalX < 0 ? 0.7 : 0.3)
    const startY = Math.max(0, box.top) + 130
    const pointerType = options.pointerType ?? 'touch'

    function send(type: string, point: { x: number; y: number }, target: EventTarget = element, secondary = false) {
      target.dispatchEvent(new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: secondary ? 18 : 17,
        pointerType,
        isPrimary: !secondary,
        clientX: startX + point.x,
        clientY: startY + point.y,
        buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
        button: 0,
        width: 1,
        height: 1,
        pressure: type === 'pointerup' || type === 'pointercancel' ? 0 : 0.5,
      }))
    }

    send('pointerdown', { x: 0, y: 0 })
    if (options.secondContact) send('pointerdown', { x: 20, y: 20 }, document.body, true)
    for (const point of options.points) send('pointermove', point)
    const last = options.points.at(-1)!
    send(options.cancel ? 'pointercancel' : 'pointerup', last)
    // A canceled pointer must not switch the month if an up event follows it.
    if (options.cancel) send('pointerup', last)
    if (options.secondContact) send('pointerup', { x: 20, y: 20 }, document.body, true)

    // Let React commit and browser layout settle before negative assertions.
    // This also avoids a same-task false pass when a rejected gesture moves later.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  }, gesture)
}
