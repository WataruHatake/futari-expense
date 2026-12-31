import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { flush, startTestApp } from './helpers/start-app'

const day = (date: string) => document.querySelector<HTMLButtonElement>('[data-day="' + date + '"]')!
// iOS can report detail=1 for both taps. No native dblclick is required.
const tap = (date: string) => fireEvent.click(day(date), { detail: 1 })
const doubleTap = (date: string) => { tap(date); tap(date) }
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

  it('同じマスの予定名と日付を押すと1件の予定を編集し、＋では同じ日に新しく追加できる', async () => {
    const app = await startTestApp({
      records: { plans: { dinner: { date: '2026-12-19', title: '食事会', who: 'both' } } },
    })
    app.selectTab('予定')
    const date = '2026-12-19'
    fireEvent.click(within(day(date)).getByText('食事会'), { detail: 1 })
    expect(app.byId('cal-detail')).toHaveTextContent('食事会')
    expect(app.byId('p-title')).toBeNull()
    tap(date)
    expect(app.byId('p-title')).toHaveValue('食事会')
    expect(app.byId('p-date')).toHaveValue(date)
    expect(app.mock.writes).toHaveLength(0)
    app.input('p-title', '夕食会')
    fireEvent.click(app.byId('p-save')!)
    await flush()
    expect(app.mock.writes).toMatchObject([{ name: 'plans', op: 'update', id: 'dinner', payload: { date, title: '夕食会' } }])
    expect(app.mock.records.plans.size).toBe(1)
    expect(app.byId('cal-detail')).toHaveTextContent('夕食会')
    fireEvent.click(app.byId('fab')!)
    expect(app.byId('p-title')).toHaveValue('')
    expect(app.byId('p-date')).toHaveValue(date)
  })

  it('複数の予定は期間中や表示しきれない予定も選べ、絞り込み後は該当する1件を直接開く', async () => {
    const date = '2027-01-01'
    const app = await startTestApp({ records: { plans: {
      trip: { date: '2026-12-30', endDate: '2027-01-03', title: '帰省', who: 'both' },
      first: { date, title: '初詣', time: '09:00', who: 'wataru' },
      lunch: { date, title: '昼食', who: 'yuna' },
      last: { date, title: '初詣', time: '16:00', who: 'yuna' },
    } } })
    app.selectTab('予定')
    doubleTap(date)
    const picker = screen.getByRole('dialog', { name: '編集する予定を選択' })
    expect(picker).toHaveTextContent('4件')
    expect(app.byId('p-title')).toBeNull()
    fireEvent.click(within(picker).getByText('16:00'))
    expect(app.byId('p-time')).toHaveValue('16:00')
    app.input('p-title', '夕方に初詣')
    fireEvent.click(app.byId('p-save')!)
    await flush()
    expect(app.mock.writes).toMatchObject([{ name: 'plans', op: 'update', id: 'last' }])
    expect(app.mock.records.plans.get('first')?.title).toBe('初詣')
    fireEvent.click(document.querySelector('[data-filter="both"]')!)
    doubleTap(date)
    expect(app.byId('p-title')).toHaveValue('帰省')
    expect(app.byId('p-date')).toHaveValue('2026-12-30')
    expect(app.byId('p-end-date')).toHaveValue('2027-01-03')
    fireEvent.click(app.byId('p-cancel')!)
    expect(day(date)).toHaveAttribute('aria-pressed', 'true')
  })

  it('前月の1件の明細は元の金額で開き、保存しても件数を増やさない', async () => {
    const date = '2026-11-30'
    const app = await startTestApp({ records: { expenses: {
      coffee: { date, title: 'コーヒー', category: 'cafe', payer: 'wataru', amount: 600 },
    } } })
    openLedger()
    fireEvent.click(day(date), { detail: 2 })
    expect(app.byId('f-date')).toHaveValue(date)
    expect(app.byId('f-amount')).toHaveValue('600')
    app.input('f-amount', '650')
    fireEvent.click(app.byId('f-save')!)
    await flush()
    expect(app.mock.writes).toMatchObject([{ name: 'expenses', op: 'update', id: 'coffee', payload: { amount: 650, date } }])
    expect(app.mock.records.expenses.size).toBe(1)
    expect(day(date)).toHaveTextContent('650円')
    fireEvent.click(app.byId('fab')!)
    expect(app.byId('f-amount')).toHaveValue('')
    expect(app.byId('f-date')).toHaveValue(date)
  })

  it('複数の明細はキャンセルで日別表示に戻り、選んだ明細だけを更新する', async () => {
    const date = '2026-12-12'
    const app = await startTestApp({ records: { expenses: {
      morning: { date, title: '外食', category: 'food', payer: 'wataru', amount: 500, memo: '朝食' },
      evening: { date, title: '外食', category: 'food', payer: 'yuna', amount: 1700, memo: '夕食' },
    } } })
    openLedger()
    doubleTap(date)
    const picker = screen.getByRole('dialog', { name: '編集する明細を選択' })
    expect(picker).toHaveTextContent('2件')
    expect(picker).toHaveTextContent('¥1,700')
    expect(app.byId('f-amount')).toBeNull()
    fireEvent.click(within(picker).getByText('キャンセル'))
    expect(day(date)).toHaveAttribute('aria-pressed', 'true')
    expect(app.mock.writes).toHaveLength(0)
    doubleTap(date)
    fireEvent.click(within(screen.getByRole('dialog')).getByText('夕食'))
    expect(app.byId('f-amount')).toHaveValue('1700')
    app.input('f-amount', '1900')
    fireEvent.click(app.byId('f-save')!)
    await flush()
    expect(app.mock.writes).toMatchObject([{ id: 'evening', op: 'update', payload: { amount: 1900 } }])
    expect(app.mock.records.expenses.get('morning')?.amount).toBe(500)
    expect(app.mock.records.expenses.size).toBe(2)
  })

  it('選択中に同期で削除された予定は候補から外し、別の予定を勝手に開かない', async () => {
    const date = '2026-12-08'
    const app = await startTestApp({ records: { plans: {
      movie: { date, title: '映画', who: 'both' }, cafe: { date, title: '喫茶店', who: 'both' },
    } } })
    app.selectTab('予定')
    doubleTap(date)
    const picker = screen.getByRole('dialog')
    app.mock.records.plans.delete('movie')
    app.mock.notify('plans')
    expect(picker).not.toHaveTextContent('映画')
    expect(picker).toHaveTextContent('喫茶店')
    expect(app.byId('p-title')).toBeNull()
    app.mock.records.plans.clear()
    app.mock.notify('plans')
    expect(picker).toHaveTextContent('この日の記録はなくなりました')
    fireEvent.click(within(picker).getByText('キャンセル'))
    expect(app.mock.writes).toHaveLength(0)
  })

  it('個人のカレンダーでは自分に見える明細だけを数え、反映された割り勘は元の総額で開く', async () => {
    const date = '2026-12-06'
    const app = await startTestApp({ records: { expenses: {
      dinner: { date, title: '割り勘の夕食', category: 'food', payer: 'split', amount: 1001 },
      movie: { date, title: '映画', category: 'play', payer: 'yuna', amount: 2000 },
    } } })
    fireEvent.click(document.querySelector('.ledger-switch button:last-child')!)
    await flush()
    fireEvent.click(within(document.querySelector<HTMLElement>('.personal-setup')!).getByText('わたる'))
    await flush()
    openLedger()
    doubleTap(date)
    expect(app.byId('f-amount')).toHaveValue('1001')
    expect(app.byId('f-save')).toHaveTextContent('ふたりに保存')
    fireEvent.click(app.byId('f-cancel')!)
    fireEvent.click(app.byId('fab')!)
    app.input('f-title', '自分のおやつ')
    app.input('f-amount', '300')
    fireEvent.click(app.byId('f-save')!)
    await flush()
    doubleTap(date)
    const picker = screen.getByRole('dialog')
    expect(picker).not.toHaveTextContent('映画')
    expect(picker).toHaveTextContent('ふたりから反映')
    expect(picker).toHaveTextContent('¥501')
    fireEvent.click(within(picker).getByText('自分のおやつ'))
    expect(app.byId('f-save')).toHaveTextContent('自分だけに保存')
    app.input('f-amount', '400')
    fireEvent.click(app.byId('f-save')!)
    await flush()
    expect(day(date)).toHaveTextContent('901円')
    expect(app.mock.writes).toHaveLength(0)
  })

  it('定期収支は該当回の編集を開き、次回以降の設定を変更しない', async () => {
    const app = await startTestApp()
    fireEvent.click(app.byId('fab')!)
    app.input('f-date', '2026-11-06')
    app.input('f-repeat', 'monthly')
    app.input('f-amount', '3200')
    fireEvent.click(app.byId('f-save')!)
    await flush()
    openLedger()
    doubleTap('2026-11-06')
    expect(app.byId('f-save')).toHaveTextContent('この回だけ保存')
    app.input('f-amount', '3500')
    fireEvent.click(app.byId('f-save')!)
    await flush()
    expect(day('2026-11-06')).toHaveTextContent('3,500円')
    fireEvent.click(screen.getAllByRole('button', { name: '次の月' })[0])
    expect(day('2026-12-06')).toHaveTextContent('3,200円')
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
