import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { flush, startTestApp } from './helpers/start-app'

const day = (date: string) => document.querySelector<HTMLButtonElement>('[data-day="' + date + '"]')!
// iOS can report detail=1 for both taps. No native dblclick is required.
const tap = (date: string) => fireEvent.click(day(date), { detail: 1 })
const openLedger = () => fireEvent.click(screen.getByRole('button', { name: 'カレンダー' }))

afterEach(() => vi.useRealTimers())

describe('カレンダーの日付を2回タップ', () => {
  it('iPhoneで2回分のクリックが1回にまとまっても予定と収支を開ける', async () => {
    const app = await startTestApp()
    const date = '2026-12-08'
    openLedger()
    fireEvent.click(day(date), { detail: 2 })
    expect(app.byId('f-date')).toHaveValue(date)
    fireEvent.click(app.byId('f-cancel')!)
    app.selectTab('予定')
    fireEvent.click(day(date), { detail: 2 })
    expect(app.byId('p-date')).toHaveValue(date)
    expect(app.mock.writes).toHaveLength(0)
  })

  it('予定名と日付が同じマスなら新規入力を開き、元の予定を変更しない', async () => {
    const app = await startTestApp({
      records: { plans: { dinner: { date: '2026-12-19', title: '食事会', who: 'both' } } },
    })
    app.selectTab('予定')
    const date = '2026-12-19'
    fireEvent.click(within(day(date)).getByText('食事会'), { detail: 1 })
    expect(app.byId('cal-detail')).toHaveTextContent('食事会')
    expect(app.byId('p-title')).toBeNull()
    tap(date)
    expect(app.byId('p-title')).toHaveValue('')
    expect(app.byId('p-date')).toHaveValue(date)
    expect(app.mock.writes).toHaveLength(0)
    app.input('p-title', '買い出し')
    fireEvent.click(app.byId('p-save')!)
    await flush()
    expect(app.mock.writes).toMatchObject([{ name: 'plans', op: 'add', payload: { date, title: '買い出し' } }])
    expect(app.byId('cal-detail')).toHaveTextContent('食事会')
    expect(app.byId('cal-detail')).toHaveTextContent('買い出し')
    fireEvent.click(document.querySelector('[data-plan="dinner"]')!)
    expect(app.byId('p-title')).toHaveValue('食事会')
  })

  it('ふたりの収支は選択済みの日でもその日で開き、キャンセルすると日別表示に戻る', async () => {
    const app = await startTestApp()
    openLedger()
    const date = '2026-12-13'
    vi.useFakeTimers()
    tap(date)
    act(() => vi.advanceTimersByTime(600))
    expect(day(date)).toHaveAttribute('aria-pressed', 'true')
    tap(date)
    expect(document.querySelector('.selected-summary')).toBeNull()
    expect(app.byId('f-date')).toBeNull()
    fireEvent.click(day(date), { detail: 2 })
    expect(app.byId('f-date')).toHaveValue(date)
    expect(app.byId('f-save')).toHaveTextContent('ふたりに保存')
    fireEvent.click(app.byId('f-cancel')!)
    expect(day(date)).toHaveAttribute('aria-pressed', 'true')
    expect(app.mock.writes).toHaveLength(0)
  })

  it('拡大した個人のカレンダーでも2タップで選択日に保存し、共有には書き込まない', async () => {
    const app = await startTestApp()
    fireEvent.click(document.querySelector('.ledger-switch button:last-child')!)
    await flush()
    fireEvent.click(within(document.querySelector<HTMLElement>('.personal-setup')!).getByText('わたる'))
    await flush()
    openLedger()
    fireEvent.click(screen.getByLabelText('カレンダーを拡大'))
    tap('2026-12-25')
    tap('2026-12-25')
    expect(app.byId('f-date')).toHaveValue('2026-12-25')
    expect(app.byId('f-save')).toHaveTextContent('自分だけに保存')
    app.input('f-amount', '1234')
    fireEvent.click(app.byId('f-save')!)
    await flush()
    expect(day('2026-12-25')).toHaveTextContent('1,234円')
    expect(app.mock.writes).toHaveLength(0)
    fireEvent.click(document.querySelector('.ledger-switch button:first-child')!)
    expect(day('2026-12-25')).not.toHaveTextContent('1,234円')
  })

  it('拡大表示で日付を押した直後に＋を押してもその日に追加できる', async () => {
    const app = await startTestApp()
    openLedger()
    fireEvent.click(screen.getByLabelText('カレンダーを拡大'))
    tap('2026-12-07')
    const add = app.byId('fab')!
    fireEvent(add, Object.assign(new Event('pointerdown', { bubbles: true }), { isPrimary: true, pointerType: 'touch' }))
    fireEvent.click(add, { detail: 1 })
    expect(app.byId('f-date')).toHaveValue('2026-12-07')
  })

  it('月外の日付は2タップ目までマスを動かさず、年をまたいだ正しい日付を開く', async () => {
    const app = await startTestApp()
    app.selectTab('予定')
    vi.useFakeTimers()
    tap('2027-01-01')
    expect(app.byId('cal-grid')).toHaveAttribute('data-month', '2026-12')
    tap('2027-01-01')
    expect(app.byId('p-date')).toHaveValue('2027-01-01')
    expect(app.byId('cal-grid')).toHaveAttribute('data-month', '2027-01')
    fireEvent.click(app.byId('p-cancel')!)
    tap('2026-12-31')
    act(() => vi.advanceTimersByTime(600))
    expect(app.byId('cal-grid')).toHaveAttribute('data-month', '2026-12')
    expect(day('2026-12-31')).toHaveAttribute('aria-pressed', 'true')
    expect(app.byId('p-date')).toBeNull()
  })

  it('初期選択日、異なる日、縦スクロールや画面の切り替えを挟んだタップを区別する', async () => {
    const app = await startTestApp()
    app.selectTab('予定')
    tap('2026-12-06')
    fireEvent.click(day('2026-12-07'), { detail: 2 })
    expect(app.byId('p-date')).toBeNull()
    const cell = day('2026-12-07')
    for (const type of ['pointerdown', 'pointercancel']) {
      fireEvent(cell, Object.assign(new Event(type, { bubbles: true }), {
        pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 100, clientY: 100,
      }))
    }
    fireEvent(cell, Object.assign(new Event('pointerdown', { bubbles: true }), {
      pointerType: 'touch', isPrimary: true, pointerId: 2, clientX: 100, clientY: 100,
    }))
    tap('2026-12-07')
    expect(app.byId('p-date')).toBeNull()
    app.selectTab('収支')
    openLedger()
    tap('2026-12-07')
    expect(app.byId('f-date')).toBeNull()
    tap('2026-12-07')
    expect(app.byId('f-date')).toHaveValue('2026-12-07')
  })
})
