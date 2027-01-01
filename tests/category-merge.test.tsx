import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { categoryTotals } from '@/lib/analysis'
import { inputCategories, readCategories } from '@/lib/categories'
import { catById } from '@/lib/constants'
import { filterExpenses, filtersForMonth } from '@/lib/expense-search'
import { buildAnalysisExport } from '@/lib/export'
import { personalDisplayCategories, personalLedger } from '@/lib/ledger'
import type { Expense } from '@/lib/types'
import { flush, startTestApp } from './helpers/start-app'

const uuid = '06A32C8D-C7F6-4D43-9963-76964B6D1F24'
const saved = {
  custom_shake: { name: ' ﾌﾟﾛﾃｲﾝ ', icon: 'cafe' },
  custom_workout: { name: '筋トレ' },
  custom_lunch: { name: '食事', archived: true },
  [uuid]: { name: 'ジム', emoji: '🏋️' },
}
const row = (category: string, amount: number): Expense => ({
  id: category, category, date: '2026-12-02', amount, title: '', memo: '', payer: 'split',
})
const rows = [
  row('food', 1300), row('dining', 2300), row('custom_lunch', 100),
  row('gym', 5000), row('custom_shake', 2501), row(uuid, 600), row('protein', 300),
  row('groceries', 1200),
]

describe('支出カテゴリの統合', () => {
  it('旧IDや追加した名前を入力・検索・集計・書き出しでまとめ、食費と収入を分ける', () => {
    const categories = readCategories({
      ...saved, custom_sales: { name: 'プロテイン', kind: 'income' }, gym: { icon: 'game' },
      custom_dinner: { name: '外食費' }, dining: { icon: 'food' },
    })
    for (const personal of [false, true]) {
      for (const recurring of [false, true]) {
        const choices = inputCategories(categories, 'expense', personal, undefined, recurring)
        const names = choices.map(c => c.name)
        expect(names).toHaveLength(26)
        expect(new Set(names).size).toBe(26)
        expect(names).toEqual(expect.arrayContaining(['外食費', '筋トレ', '食費', 'カフェ', 'スタバ', 'サブスク', 'AIサブスク']))
        expect(names.some(name => ['プロテイン', '食事', 'ジム'].includes(name))).toBe(false)
      }
    }
    expect(catById('custom_sales', categories)).toMatchObject({ name: 'プロテイン', kind: 'income' })
    expect(catById('custom_shake', categories)).toMatchObject({ id: 'gym', icon: 'game' })
    expect(catById('custom_dinner', categories)).toMatchObject({ id: 'dining', icon: 'food' })
    expect(categoryTotals(rows, categories).map(p => [p.cat.name, p.value])).toEqual([
      ['筋トレ', 8401], ['外食費', 3700], ['食費', 1200],
    ])
    const find = (query: string, category = '') => filterExpenses(rows, categories, {
      ...filtersForMonth('2026-12', category), query,
    })
    expect(find('筋トレ')).toEqual(rows.slice(3, 7))
    expect(find('ぷろていん')).toEqual([rows[4], rows[6]])
    expect(find('', 'dining')).toEqual(rows.slice(0, 3))
    expect(find('食事')).toEqual([rows[0], rows[2]])
    const exported = buildAnalysisExport({ mode: 'demo', expenses: rows, categories, plans: [], budgetPolicies: [] })
    expect(exported.expenses.map(e => e.category)).toEqual([
      '外食費', '外食費', '外食費', '筋トレ', '筋トレ', '筋トレ', '筋トレ', '食費',
    ])
    expect(exported.expenses[4].paidBy).toEqual({ wataru: 1251, yuna: 1250 })
    expect(rows[4].category).toBe('custom_shake')
  })

  it('同じ追加IDを個人と共有が別の意味で使っても、割り勘と個人用の分類を混ぜない', () => {
    const shared = readCategories(saved)
    const own = readCategories({ custom_shake: { name: '資格' }, custom_me: { name: 'プロテイン' } })
    const combined = personalDisplayCategories(own, shared)
    const projected = personalLedger([
      { ...row('custom_shake', 800), kind: 'expense' },
      { ...row('custom_me', 300), kind: 'expense' },
    ], [rows[4], rows[5]], 'wataru')
    expect(categoryTotals(projected, combined).map(p => [p.cat.name, p.value])).toEqual([
      ['筋トレ', 1851], ['資格', 800],
    ])
    expect(catById('shared:custom_shake', own).id).toBe('other')
    expect(catById('custom_me', shared).id).toBe('other')
    expect(catById('custom_shake', readCategories()).id).toBe('other')
  })

  it('統合前のIDで編集・取消・金額変更ができ、分析の1項目から元の明細をすべて開ける', async () => {
    const app = await startTestApp({ records: {
      settings: { main: { expenseCategories: saved } },
      expenses: Object.fromEntries(rows.map(({ id, ...data }) => [id, data])),
    } })
    const tap = (selector: string) => fireEvent.click(document.querySelector<HTMLElement>(selector)!)
    expect(app.mock.writes).toHaveLength(0)
    expect(document.querySelector('.ledger-switch button:last-child svg circle')).toBeInTheDocument()
    expect(document.querySelector('.ledger-switch button:last-child svg rect')).toBeNull()
    tap('[data-expense="food"]')
    expect(document.querySelector('#f-cats .active')).toHaveTextContent('外食費')
    tap('#f-cancel')
    tap('[data-expense="custom_shake"]')
    expect(document.querySelector('#f-cats .active')).toHaveTextContent('筋トレ')
    tap('.more-categories')
    expect(within(app.byId('f-cats')!).getAllByText('筋トレ')).toHaveLength(1)
    app.input('f-amount', '2503')
    tap('#f-save')
    await flush()
    expect(app.mock.records.expenses.get('custom_shake')).toMatchObject({ amount: 2503, category: 'custom_shake' })
    app.selectTab('分析')
    const training = document.querySelector('.legend-row [data-icon="gym"]')!.closest('button')!
    expect(training).toHaveAccessibleName(/筋トレ.*8,403.*支出明細/)
    fireEvent.click(training)
    expect(screen.getByLabelText('カテゴリで絞り込み')).toHaveValue('gym')
    expect(app.byId('expense-summary')).toHaveTextContent('4件')
    expect(document.querySelectorAll('[data-expense]')).toHaveLength(4)
  })

  it('削除済みの統合先は勝手に復活せず、旧名での追加を防ぎ、既存の明細を開ける', async () => {
    const categories = readCategories({ ...saved, gym: { archived: true } })
    expect(inputCategories(categories, 'expense', true).some(c => c.name === '筋トレ')).toBe(false)
    expect(inputCategories(categories, 'expense', true, uuid).find(c => c.id === uuid)?.name).toBe('筋トレ')
    const app = await startTestApp()
    app.selectTab('設定')
    fireEvent.click(document.querySelector('.category-settings summary')!)
    fireEvent.click(screen.getByText('カテゴリを追加'))
    for (const name of ['ﾌﾟﾛﾃｲﾝ', 'ジム']) {
      app.input('category-name', name)
      fireEvent.click(screen.getByText('追加する'))
      expect(screen.getByRole('alert')).toHaveTextContent('筋トレ')
    }
    expect(app.mock.writes).toHaveLength(0)
  })

  it('追加カテゴリで登録した定期支出と個人への保存先変更で、分類と支払額を引き継ぐ', async () => {
    const app = await startTestApp({ records: { settings: { main: {
      expenseCategories: saved,
      recurring: { protein: {
        frequency: 'monthly', revision: 1, ts: 1, endDate: null,
        entry: {
          title: '月会費', memo: '', kind: 'expense', category: 'custom_shake', amount: 2800,
          date: '2026-12-01', payer: 'wataru', splitMode: null,
          splitAmtWataru: null, splitAmtYuna: null, splitPctWataru: null,
        },
      } },
    } } } })
    const tap = (selector: string) => fireEvent.click(document.querySelector<HTMLElement>(selector)!)
    tap('[aria-label="定期収支"]')
    expect(document.querySelector('.repeat-item')).toHaveTextContent('筋トレ')
    tap('.repeat-item')
    expect(document.querySelector('#f-cats .active')).toHaveTextContent('筋トレ')
    fireEvent.click(within(screen.getByRole('group', { name: '保存先' })).getByText('個人'))
    await flush()
    tap('.personal-setup .pick')
    await flush()
    expect(document.querySelector('#f-cats .active')).toHaveAttribute('data-pick', 'gym')
    expect(app.byId('f-amount')).toHaveValue('2800')
    fireEvent.click(within(screen.getByRole('group', { name: '保存先' })).getByText('ふたり'))
    await flush()
    expect(document.querySelector('#f-cats .active')).toHaveAttribute('data-pick', 'custom_shake')
    expect(app.mock.records.settings.get('main')?.recurring?.protein.entry.category).toBe('custom_shake')
  })
})
