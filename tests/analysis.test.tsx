import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { categoryTotals, savingsRows } from '@/lib/analysis'
import { readCategories } from '@/lib/categories'
import { filterExpenses, filtersForPeriod } from '@/lib/expense-search'
import { personalLedger } from '@/lib/ledger'
import type { Expense } from '@/lib/types'

import { flush, startTestApp } from './helpers/start-app'

const base: Expense = {
  id: 'one', category: 'dining', date: '2026-01-01', amount: 3200, title: '朝食', memo: '', payer: 'wataru',
}
const records: Expense[] = [
  { ...base, id: 'past', date: '2025-12-31', amount: 4000, category: 'refund', kind: 'income', title: '前年の返金' },
  base,
  { ...base, id: 'treat', date: '2026-12-05', amount: 1200, excludeFromRatio: true, title: '夕食' },
  { ...base, id: 'pair', date: '2026-12-06', amount: 1201, category: 'cafe', payer: 'split', title: '喫茶店' },
  { ...base, id: 'received', date: '2026-12-06', amount: 500, kind: 'income', title: '料金の返金' },
  { ...base, id: 'next', date: '2027-01-01', amount: 2000, title: '翌年の支払い' },
]
const categories = readCategories()

describe('収支のグラフ集計', () => {
  it('支出と収入は同じカテゴリでも独立し、おごりは年の支出に含める', () => {
    const expenses = filterExpenses(records, categories, filtersForPeriod('2026', 'expense'))
    expect(categoryTotals(expenses, categories).map(p => [p.cat.id, p.value])).toEqual([['dining', 4400], ['cafe', 1201]])
    expect(filterExpenses(records, categories, filtersForPeriod('2026', 'income', 'dining'))).toEqual([records[4]])
    expect(filterExpenses(records, categories, filtersForPeriod('2026-12', 'expense', 'dining'))).toEqual([records[2]])
    expect(categoryTotals([{ ...base, category: 'missing' }], categories)[0].cat.id).toBe('other')
  })

  it('前年からの累計に毎月の増減だけを加え、空白月、赤字、年越しも各月の収支と一致する', () => {
    const rows = savingsRows([...records].reverse(), '2026-12')
    expect(rows).toHaveLength(14)
    expect(rows[0]).toEqual({ month: '2025-12', balance: 4000, change: 4000 })
    expect(rows[1]).toEqual({ month: '2026-01', balance: 800, change: -3200 })
    expect(rows[2]).toEqual({ month: '2026-02', balance: 800, change: 0 })
    expect(rows.at(-2)).toEqual({ month: '2026-12', balance: -1101, change: -1901 })
    expect(rows.at(-1)).toEqual({ month: '2027-01', balance: -3101, change: -2000 })
    expect(savingsRows([], '2026-12')).toEqual([])
    expect(savingsRows([base], '2026-03')).toHaveLength(3)
  })

  it('個人の貯金額に反映するのは自分の分だけで、共有への二重計上はない', () => {
    const first = personalLedger([], records, 'wataru')
    const second = personalLedger([], records, 'yuna')
    const balance = (list: Expense[]) => savingsRows(list, '2026-12').find(row => row.month === '2026-12')!.balance
    expect(balance(first)).toBe(-501)
    expect(balance(second)).toBe(-600)
    expect(balance(first) + balance(second)).toBe(balance(records))
  })
})

function chart(name: string) {
  fireEvent.click(screen.getByRole('radio', { name }))
}

function chartNames() {
  const tabs = screen.getByRole('radiogroup', { name: 'グラフの種類' })
  return within(tabs).getAllByRole('radio').map(b => b.textContent)
}

async function openPersonal() {
  fireEvent.click(screen.getByRole('button', { name: '個人' }))
  await flush()
  fireEvent.click(screen.getByRole('button', { name: 'わたる' }))
  await flush()
}

const fixtures = { expenses: Object.fromEntries(records.map(entry => [entry.id, entry])) }

describe('分析ビュー', () => {
  it('ふたりでは4種類を表示し、収入のある月も支出だけを集計して年間支出の明細に移動できる', async () => {
    const app = await startTestApp({ records: fixtures })
    app.selectTab('分析')
    expect(chartNames()).toEqual(['支出', '年間支出', '負担比', '共同貯金'])
    expect(app.byId('donut-area')).toHaveTextContent('¥2,401')
    expect(screen.queryByLabelText('月間収支')).toBeNull()
    expect(app.byId('burden-area')).toBeNull()
    chart('年間支出')
    expect(app.byId('month-label')).toHaveTextContent('2026年')
    expect(app.byId('donut-area')).toHaveTextContent('¥5,601')
    fireEvent.click(document.querySelector('.legend-row')!)
    expect(screen.getByLabelText('対象期間')).toHaveValue('2026')
    expect(screen.getByLabelText('カテゴリで絞り込み')).toHaveValue('dining')
    expect(app.byId('expense-summary')).toHaveTextContent('2件')
    expect(screen.getByLabelText('検索結果の収支')).toHaveTextContent('−4,400円')
    expect(app.byId('expense-list')).not.toHaveTextContent('返金')
    fireEvent.click(screen.getByLabelText('検索を閉じる'))
    expect(screen.getByRole('radio', { name: '年間支出' })).toBeChecked()
  })

  it('負担比は月ごとにおごりと収入を除いて集計し、共同貯金は口座の設定から始まる', async () => {
    const app = await startTestApp({ records: fixtures })
    app.selectTab('分析')
    chart('負担比')
    expect(app.byId('donut-area')).toBeNull()
    expect(app.byId('bars-area')).toBeNull()
    expect(app.byId('burden-card')).toHaveTextContent('対象 ¥1,201 ／ おごり ¥1,200 を除外')
    expect(app.byId('burden-area')).toHaveTextContent('わたる50%¥601')
    expect(app.byId('burden-area')).toHaveTextContent('ゆな50%¥600')
    fireEvent.click(screen.getByLabelText('前の月'))
    expect(app.byId('month-label')).toHaveTextContent('2026年11月')
    expect(app.byId('burden-area')).toHaveTextContent('この月の支出はまだありません。')
    fireEvent.click(screen.getByLabelText('今月に戻る'))
    expect(app.byId('burden-card')).toHaveTextContent('対象 ¥1,201')
    chart('共同貯金')
    expect(screen.getByRole('button', { name: '記録を始める' })).toBeInTheDocument()
    expect(app.byId('burden-card')).toBeNull()
    expect(app.byId('month-label')).toBeNull()
    expect(document.querySelector('.savings-panel')).toBeNull()
    expect(app.mock.writes).toEqual([])
  })

  it('個人は従来の5種類で、年間収入の合計から同じ年の収入明細を開ける', async () => {
    const app = await startTestApp({ records: fixtures })
    app.selectTab('分析')
    await openPersonal()
    expect(chartNames()).toEqual(['支出', '収入', '貯金額', '年間支出', '年間収入'])
    chart('収入')
    expect(app.byId('donut-area')).toHaveTextContent('¥500')
    chart('年間支出')
    expect(app.byId('donut-area')).toHaveTextContent('¥5,001')
    chart('年間収入')
    fireEvent.click(document.querySelector('.analysis-total')!)
    expect(app.byId('expense-summary')).toHaveTextContent('1件')
    expect(app.byId('expense-list')).toHaveTextContent('料金の返金')
    expect(app.byId('expense-list')).not.toHaveTextContent('前年の返金')
    fireEvent.change(screen.getByLabelText('対象期間'), { target: { value: '2025' } })
    expect(app.byId('expense-list')).toHaveTextContent('前年の返金')
    fireEvent.click(screen.getByLabelText('検索を閉じる'))
    fireEvent.click(screen.getByLabelText('前の年'))
    expect(app.byId('donut-area')).toHaveTextContent('¥4,000')
    fireEvent.click(screen.getByLabelText('今年に戻る'))
    expect(app.byId('donut-area')).toHaveTextContent('¥500')
  })

  it('個人の貯金額は表示期間に合わせて月行を更新し、年をまたいでも明細から元の期間に戻る', async () => {
    const app = await startTestApp({ records: fixtures })
    app.selectTab('分析')
    await openPersonal()
    chart('貯金額')
    expect(document.querySelectorAll('.saving-month')).toHaveLength(6)
    expect(document.querySelector('.saving-month:last-child')).toHaveClass('below')
    expect(document.querySelector('.savings-row')).toHaveTextContent('12月−501円前月比 −1,301円')
    fireEvent.click(document.querySelector('.saving-month:last-child')!)
    expect(screen.getByLabelText('対象期間')).toHaveValue('2026-12')
    expect(screen.getByLabelText('検索結果の収支')).toHaveTextContent('−1,301円')
    fireEvent.click(screen.getByLabelText('検索を閉じる'))
    expect(screen.getByRole('radio', { name: '貯金額' })).toBeChecked()
    fireEvent.click(screen.getByLabelText('縮小して表示月数を増やす'))
    fireEvent.click(screen.getByLabelText('前の期間'))
    expect(document.querySelector('.savings-period')).toHaveTextContent('2025年12月〜2026年6月')
    expect(document.querySelectorAll('.savings-row')).toHaveLength(7)
    expect(screen.getByLabelText('前の期間')).toBeDisabled()
    fireEvent.click(document.querySelector('.savings-row:last-child')!)
    expect(screen.getByLabelText('対象期間')).toHaveValue('2025-12')
    expect(app.byId('expense-list')).toHaveTextContent('前年の返金')
    fireEvent.click(screen.getByLabelText('検索を閉じる'))
    expect(document.querySelector('.savings-period')).toHaveTextContent('2025年12月〜2026年6月')
    fireEvent.click(screen.getByLabelText('次の期間'))
    expect(document.querySelector('.savings-period')).toHaveTextContent('2026年7月〜2027年1月')
    fireEvent.click(screen.getByLabelText('拡大して表示月数を減らす'))
    expect(document.querySelectorAll('.savings-row')).toHaveLength(6)
  })

  it('個人の給与は個人の年間収入と累計だけに反映し、ふたりに切り替えると残らない', async () => {
    const app = await startTestApp({ records: fixtures })
    await openPersonal()
    fireEvent.click(app.byId('fab')!)
    fireEvent.click(document.querySelector('.entry-kind input[value="income"]')!)
    app.input('f-amount', '180000')
    app.input('f-title', '本人用の給与')
    fireEvent.click(app.byId('f-save')!)
    await flush()
    app.selectTab('分析')
    chart('年間収入')
    expect(app.byId('donut-area')).toHaveTextContent('¥180,500')
    fireEvent.click(document.querySelector('.legend-row')!)
    expect(app.byId('expense-list')).toHaveTextContent('本人用の給与')
    fireEvent.click(screen.getByLabelText('検索を閉じる'))
    chart('貯金額')
    expect(document.querySelector('.savings-row')).toHaveTextContent('179,499円')
    fireEvent.click(document.querySelector('.ledger-switch button:first-child')!)
    expect(document.body).not.toHaveTextContent('179,499円')
    expect(document.querySelector('.savings-row')).toBeNull()
    expect(screen.getByRole('radio', { name: '支出' })).toBeChecked()
    expect(app.byId('donut-area')).toHaveTextContent('¥2,401')
    chart('負担比')
    fireEvent.click(screen.getByRole('button', { name: '個人' }))
    await flush()
    expect(screen.getByRole('radio', { name: '貯金額' })).toBeChecked()
    expect(document.querySelector('.savings-row')).toHaveTextContent('179,499円')
    chart('年間収入')
    fireEvent.click(screen.getByRole('button', { name: 'ふたり' }))
    expect(screen.getByRole('radio', { name: '負担比' })).toBeChecked()
    expect(document.body).not.toHaveTextContent('180,500')
    expect(screen.queryByRole('radio', { name: '年間収入' })).toBeNull()
    expect(app.mock.writes).toEqual([])
  })
})
