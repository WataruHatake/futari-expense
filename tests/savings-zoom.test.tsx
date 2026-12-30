import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { monthsBetween } from '@/lib/analysis'
import { savingsWindow, scaleViewport } from '@/lib/savings-window'
import { startTestApp } from './helpers/start-app'

const history = [...monthsBetween('2024-01', '2026-12')].map((month, i) => ({ month, balance: i, change: 1 }))

describe('貯金グラフの表示範囲', () => {
  it('指の中点にある月を動かさずに拡大し、端や1〜24か月の範囲で止める', () => {
    const initial = { start: 10, size: 12 }
    const resize = (scale: number, at = 0.25) => scaleViewport(initial, history.length, 0.25, at, scale)
    expect(resize(2)).toEqual({ start: 11.5, size: 6 })
    expect(resize(2, 0.5)).toEqual({ start: 10, size: 6 })
    expect(resize(0.1)).toEqual({ start: 7, size: 24 })
    expect(resize(20)).toEqual({ start: 12.75, size: 1 })
    expect(resize(1, 2)).toEqual({ start: 0, size: 12 })
    expect(resize(1, -2)).toEqual({ start: 24, size: 12 })
    expect(scaleViewport({ start: 0, size: 2 }, 2, 0.5, 0.5, 0.1)).toEqual({ start: 0, size: 2 })
  })

  it('過去の記録が増えても同じ年月を保ち、別の月へ移動したときは表示月数だけを引き継ぐ', () => {
    const onRange = vi.fn()
    const focus = '2026-12'
    const initial = savingsWindow(history, focus, { onRange })
    expect(initial.viewport).toEqual({ start: 30, size: 6 })
    initial.show({ start: 6.2, size: 23.8 })
    const range = onRange.mock.calls[0][0]
    expect(range).toEqual({ focus, months: 24, end: '2026-06' })
    const earlier = [{ month: '2023-12', balance: 0, change: 0 }, ...history]
    expect(savingsWindow(earlier, focus, { range, onRange }).visible).toEqual(history.slice(6, 30))
    expect(savingsWindow(history, '2025-12', { range, onRange }).visible).toEqual(history.slice(0, 24))
    expect(savingsWindow(history.slice(-1), focus, { range, onRange }).visible).toEqual(history.slice(-1))
    expect(savingsWindow([], focus, { range, onRange }).visible).toEqual([])
  })
})

async function openChart() {
  const app = await startTestApp({ records: { settings: { main: {
    jointAccount: { config: { date: '2024-01-01', opening: 1000, goal: null }, entries: {
      deposit: { kind: 'yuna', amount: 2000, date: '2026-12-01', memo: '' },
    } },
  } } } })
  app.selectTab('分析')
  fireEvent.click(screen.getByRole('radio', { name: '共同貯金' }))
  const plot = screen.getByRole('group', { name: '共同口座の残高の推移' })
  vi.spyOn(plot, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 100, 300, 170))
  const pointer = (type: string, id: number, x: number, y = 80) => {
    const event = new MouseEvent('pointer' + type, { bubbles: true, clientX: x + 20, clientY: y + 100 })
    Object.assign(event, { pointerId: id, pointerType: 'touch' })
    fireEvent(plot, event)
  }
  const period = document.querySelector('.savings-period')!
  const bars = () => plot.querySelectorAll('button')
  return { app, pointer, period, bars }
}

describe('貯金グラフの操作', () => {
  it('2本指ズームと横移動で期間を調整し、指を離した直後のクリックは明細を変えない', async () => {
    const { app, pointer, period, bars } = await openChart()
    expect(period).toHaveTextContent('2026年7月〜12月')
    pointer('down', 1, 100)
    pointer('down', 2, 200)
    pointer('move', 1, 50)
    pointer('move', 2, 250)
    pointer('up', 1, 50)
    pointer('move', 2, 20)
    pointer('up', 2, 20)
    expect(bars()).toHaveLength(3)
    expect(period).toHaveTextContent('2026年9月〜11月')
    fireEvent.click(bars()[0], { detail: 1 })
    expect(document.querySelector('.account-month')).toHaveTextContent('2026年11月')
    pointer('down', 3, 40)
    pointer('move', 3, 240)
    pointer('up', 3, 240)
    expect(period).toHaveTextContent('2026年7月〜9月')
    expect(document.querySelector('.account-amount')).toHaveTextContent('1,000円')
    pointer('down', 4, 50)
    pointer('down', 5, 250)
    pointer('move', 4, 125)
    pointer('move', 5, 175)
    pointer('up', 5, 175)
    pointer('up', 4, 125)
    expect(bars()).toHaveLength(12)
    pointer('down', 6, 15)
    pointer('up', 6, 15)
    fireEvent.click(bars()[0], { detail: 1 })
    expect(bars()[0]).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByLabelText('最新の期間に戻る'))
    expect(bars()).toHaveLength(6)
    expect(document.querySelector('.account-amount')).toHaveTextContent('3,000円')
    expect(app.mock.writes).toEqual([])
  })

  it('縦スクロールと操作の中断で期間を変えず、キーボードからも月を選べる', async () => {
    const { pointer, period, bars } = await openChart()
    pointer('down', 1, 80)
    pointer('move', 1, 110, 150)
    pointer('cancel', 1, 110, 150)
    pointer('down', 2, 70)
    pointer('down', 3, 230)
    pointer('move', 3, 120)
    pointer('cancel', 3, 120)
    pointer('up', 2, 70)
    expect(period).toHaveTextContent('2026年7月〜12月')
    expect(bars()).toHaveLength(6)
    fireEvent.click(bars()[1], { detail: 0 })
    expect(document.querySelector('.account-month')).toHaveTextContent('2026年8月')
    fireEvent.click(screen.getByLabelText('最新の期間に戻る'))
    expect(document.querySelector('.account-month')).toHaveTextContent('2026年12月')
  })
})
