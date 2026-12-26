import { describe, expect, it } from 'vitest'
import { budgetPeriod, readBudgetPolicies } from '@/lib/budget'
import { inputCategories, readCategories } from '@/lib/categories'
import { filterExpenses, filtersForMonth, filtersForRecentYear } from '@/lib/expense-search'
import { buildAnalysisExport } from '@/lib/export'
import { parseYen } from '@/lib/format'
import { cashflow, entriesByDate, personalInput, personalLedger, signedYen } from '@/lib/ledger'
import { spentInMonth, totalBurden } from '@/lib/money'
import type { Expense, PersonalEntry } from '@/lib/types'

const month = '2026-12'
const entry: Expense = {
  id: 'a', title: 'レストラン', date: '2026-12-02', memo: '', amount: 3000, category: 'dining', payer: 'wataru',
}
const shared: Expense[] = [
  entry,
  { ...entry, id: 'b', payer: 'yuna', amount: 5100, excludeFromRatio: true },
  { ...entry, id: 'c', payer: 'split', amount: 1001, splitMode: 'equal', date: '2026-12-03' },
  { ...entry, id: 'd', payer: 'split', amount: 800, kind: 'income', category: 'refund', splitMode: 'percent', splitPctWataru: 25 },
]
const salary: PersonalEntry = {
  id: 'a', date: '2026-12-02', category: 'salary', title: 'お給料', memo: '自分用', amount: 200000, kind: 'income',
}

describe('ふたりと個人での収支と負担比', () => {
  it('おごりは月の支出・予算・繰り越しに含め、収入とともに負担比だけから外す', () => {
    expect(spentInMonth(shared, month)).toBe(9101)
    expect(totalBurden(shared)).toEqual({ wataru: 3501, yuna: 500 })
    expect(cashflow(shared)).toEqual({ spending: 9101, income: 800, balance: -8301 })
    expect(totalBurden([shared[1], shared[3]])).toEqual({ wataru: 0, yuna: 0 })
    const policies = readBudgetPolicies({ budget: 10000 }, shared, month)
    expect(budgetPeriod(policies, shared, '2027-01', '2027-01').carryIn).toBe(899)
    expect(budgetPeriod([{ ...policies[0], leftoverMode: 'save' }], shared, '2027-01', '2027-01').savings).toBe(899)
    expect(readBudgetPolicies({ budget: 1 }, [{ date: '2000-01-01', kind: 'income' }], month)[0].month).toBe(month)
  })

  it('共有支出は払った人だけに、割り勘と収入は実額で反映し、個人入力と同一IDでも区別する', () => {
    const me = personalLedger([salary], shared, 'wataru')
    const other = personalLedger([], shared, 'yuna')
    expect(new Set(me.map(e => e.id)).size).toBe(me.length)
    expect(cashflow(me)).toEqual({ spending: 3501, income: 200200, balance: 196699 })
    expect(cashflow(other)).toEqual({ spending: 5600, income: 600, balance: -5000 })
    expect(JSON.stringify(other)).not.toContain('自分用')
    expect(me.find(e => e.sharedTotal === 1001)?.amount).toBe(501)
    expect(cashflow(entriesByDate(me, month).get('2026-12-02')!)).toEqual({ spending: 3000, income: 200200, balance: 197200 })
    expect(entriesByDate(me, '2026-11').size).toBe(0)
    expect(signedYen(-1899)).toBe('−¥1,899')
    expect(signedYen(0)).toBe('¥0')
  })

  it('固定額の割り勘・全額おごり・0円側・変更・削除で二重計上しない', () => {
    const paid: Expense = { ...entry, payer: 'split', splitMode: 'amount', splitAmtWataru: 0, splitAmtYuna: 3000, excludeFromRatio: true }
    expect(personalLedger([], [paid], 'wataru')).toHaveLength(0)
    expect(cashflow(personalLedger([], [paid], 'yuna')).spending).toBe(3000)
    const changed = { ...paid, splitAmtWataru: 1234, splitAmtYuna: 1766 }
    expect(cashflow(personalLedger([], [changed], 'yuna')).spending).toBe(1766)
    expect(cashflow(personalLedger([], [], 'yuna')).spending).toBe(0)
    expect(totalBurden([changed])).toEqual({ wataru: 0, yuna: 0 })
  })

  it('共有JSONはおごりの実額・除外情報と収入を区別する。個人用の書き込みには配分を持たせない', () => {
    const data = buildAnalysisExport({ mode: 'firebase', expenses: shared, plans: [], budgetPolicies: [] })
    expect(data.expenses).toHaveLength(3)
    expect(data.expenses[1]).toMatchObject({ excludeFromRatio: true, paidBy: { wataru: 0, yuna: 5100 } })
    expect(data.incomes).toHaveLength(1)
    expect(data.incomes[0].receivedBy).toEqual({ wataru: 200, yuna: 600 })
    const record = personalInput({
      ...entry, payer: 'split', splitMode: 'equal', splitPctWataru: null, splitAmtWataru: null, splitAmtYuna: null, excludeFromRatio: true,
    })
    expect(Object.keys(record).sort()).toEqual(['amount', 'category', 'date', 'kind', 'memo', 'title'])
  })

  it('カンマや全角表記を扱い、不正な符号・桁区切り・小数は保存しない', () => {
    for (const value of ['１２，３４５', '￥１２３４５', '12,345円', ' ¥12,345 ']) expect(parseYen(value, 1)).toBe(12345)
    for (const value of ['0', '1e3', '一万円', '13,00', '-1', '1.2', '１．２', '1 2', '¥', '９００７１９９２５４７４０９９２']) {
      expect(parseYen(value, 1)).toBeNull()
    }
  })

  it('新設カテゴリと同名の旧カテゴリは従来のIDと線画で1件だけ選べ、既存の編集も維持する', () => {
    const categories = readCategories({
      custom_togo: { name: 'ｽﾀﾊﾞ', emoji: '☕' },
      custom_hidden: { name: 'ジム', emoji: '🏋️', archived: true },
    })
    for (const personal of [true, false]) {
      const available = inputCategories(categories, 'expense', personal)
      expect(available.filter(c => c.name.normalize('NFKC') === 'スタバ').map(c => c.id)).toEqual(['custom_togo'])
      expect(available.slice(0, 8).find(c => c.id === 'custom_togo')?.icon).toBe('starbucks')
      expect(available.some(c => c.id === 'custom_hidden')).toBe(false)
      expect(available.some(c => c.id === 'gym')).toBe(true)
      const edited = inputCategories(categories, 'expense', personal, 'starbucks')
      expect(edited.find(c => c.id === 'starbucks')).toBeTruthy()
      expect(edited.find(c => c.id === 'custom_togo')).toBeUndefined()
      expect(inputCategories(categories, 'expense', personal, 'custom_hidden').some(c => c.id === 'custom_hidden')).toBe(true)
    }
  })

  it('直近1年の検索では当日を含め、前年の同日と未来を除外する。うるう日でも3月1日を含める', () => {
    const withinYear = (today: string, dates: string[]) => filterExpenses(
      dates.map(date => ({ ...entry, date })), readCategories(), filtersForRecentYear(today),
    ).map(item => item.date)
    expect(withinYear('2026-12-06', ['2025-12-06', '2025-12-07', '2026-12-06', '2026-12-07']))
      .toEqual(['2025-12-07', '2026-12-06'])
    expect(withinYear('2024-02-29', ['2023-02-28', '2023-03-01', '2024-02-29', '2024-03-01']))
      .toEqual(['2023-03-01', '2024-02-29'])
  })

  it('複数語・半角カナ・全角金額・カテゴリ・人・月で検索する', () => {
    const categories = readCategories()
    const terms = { ...filtersForMonth(month, 'dining'), query: 'れすとらん　５，１００円', payer: 'yuna' as const }
    expect(filterExpenses(shared, categories, terms)).toEqual([shared[1]])
    expect(filterExpenses(shared, categories, { ...terms, month: '2026-11' })).toEqual([])
    expect(filterExpenses(shared, categories, { ...terms, query: 'ﾚｽﾄﾗﾝ 外食費', month: '' })).toEqual([shared[1]])
    expect(filterExpenses(shared, categories, { ...filtersForMonth(month), query: 'おごり' })).toEqual([shared[1]])
    expect(filterExpenses(shared, categories, { ...filtersForMonth(month), query: '収入' })).toEqual([shared[3]])
  })
})
