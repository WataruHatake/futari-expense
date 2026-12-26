import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { categoryTotals, savingsForYear } from '@/lib/analysis'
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
    const rows = savingsForYear([...records].reverse(), '2026', '2026-12')
    expect(rows).toHaveLength(12)
    expect(rows[0]).toEqual({ month: '2026-01', balance: 800, change: -3200 })
    expect(rows[1]).toEqual({ month: '2026-02', balance: 800, change: 0 })
    expect(rows.at(-1)).toEqual({ month: '2026-12', balance: -1101, change: -1901 })
    expect(savingsForYear(records, '2027', '2026-12')).toEqual([{ month: '2027-01', balance: -3101, change: -2000 }])
    expect(savingsForYear(records, '2024', '2026-12')).toEqual([])
    expect(savingsForYear([], '2026', '2026-12')).toEqual([])
    expect(savingsForYear([base], '2026', '2026-03')).toHaveLength(3)
  })

  it('個人の貯金額に反映するのは自分の分だけで、共有への二重計上はない', () => {
    const first = personalLedger([], records, 'wataru')
    const second = personalLedger([], records, 'yuna')
    const balance = (list: Expense[]) => savingsForYear(list, '2026', '2026-12').at(-1)!.balance
    expect(balance(first)).toBe(-501)
    expect(balance(second)).toBe(-600)
    expect(balance(first) + balance(second)).toBe(balance(records))
  })
})

function chart(name: string) {
  fireEvent.click(screen.getByRole('radio', { name }))
}

const fixtures = { expenses: Object.fromEntries(records.map(entry => [entry.id, entry])) }

describe('分析ビュー', () => {
  it('5種類を切り替え、年間支出のカテゴリ・年間収入の合計から同じ期間と種類の明細を開ける', async () => {
    const app = await startTestApp({ records: fixtures })
    app.selectTab('分析')
    const tabs = screen.getByRole('radiogroup', { name: 'グラフの種類' })
    expect(within(tabs).getAllByRole('radio').map(b => b.textContent)).toEqual(['支出', '収入', '貯金額', '年間支出', '年間収入'])
    expect(app.byId('donut-area')).toHaveTextContent('¥2,401')
    expect(app.byId('burden-excluded')).toHaveTextContent('おごり ¥1,200')
    chart('収入')
    expect(app.byId('donut-area')).toHaveTextContent('¥500')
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

  it('貯金額の棒と月行が対応し、明細を閉じると同じ年に戻る。記録がない年でも移動できる', async () => {
    const app = await startTestApp({ records: fixtures })
    app.selectTab('分析')
    chart('貯金額')
    expect(document.querySelectorAll('.saving-month')).toHaveLength(12)
    expect(document.querySelector('.saving-month:last-child')).toHaveClass('below')
    expect(document.querySelector('.savings-row')).toHaveTextContent('12月−1,101円前月比 −1,901円')
    fireEvent.click(document.querySelector('.saving-month:last-child')!)
    expect(screen.getByLabelText('対象期間')).toHaveValue('2026-12')
    expect(screen.getByLabelText('検索結果の収支')).toHaveTextContent('−1,901円')
    fireEvent.click(screen.getByLabelText('検索を閉じる'))
    expect(screen.getByRole('radio', { name: '貯金額' })).toBeChecked()
    fireEvent.click(screen.getByLabelText('前の年'))
    fireEvent.click(screen.getByLabelText('前の年'))
    expect(document.querySelector('.chart-empty')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('次の年'))
    expect(document.querySelectorAll('.savings-row')).toHaveLength(1)
  })

  it('個人の給与は個人の年間収入と累計だけに反映し、ふたりに切り替えると残らない', async () => {
    const app = await startTestApp({ records: fixtures })
    fireEvent.click(document.querySelector('.ledger-switch button:last-child')!)
    await flush()
    fireEvent.click(document.querySelector('.personal-setup .pick')!)
    await flush()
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
    expect(document.querySelector('.savings-row')).toHaveTextContent('−1,101円')
    chart('年間収入')
    expect(app.byId('donut-area')).toHaveTextContent('¥500')
    expect(app.mock.writes).toEqual([])
  })
})
