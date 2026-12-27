import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { inputCategories, readCategories } from '@/lib/categories'
import { CATEGORIES } from '@/lib/constants'
import { filterExpenses, filtersForMonth } from '@/lib/expense-search'
import { flush, startTestApp } from './helpers/start-app'

const tap = (selector: string) => fireEvent.click(document.querySelector<HTMLElement>(selector)!)

describe('収入と支出のアイコン', () => {
  it('収入だけで20種類の異なる線画を使え、個人で追加した絵柄を共有側に出さない', async () => {
    const app = await startTestApp()
    tap('.ledger-switch button:last-child')
    await flush()
    tap('.personal-setup .pick')
    await flush()
    tap('#fab')
    tap('.entry-kind input[value="income"]')
    app.input('f-amount', '9200')
    tap('.more-categories')
    const income = within(app.byId('f-cats')!)
    const icons = income.getAllByRole('button').map(b => b.querySelector('svg')!)
    expect(icons).toHaveLength(20)
    expect(new Set(icons.map(svg => svg.innerHTML)).size).toBe(icons.length)
    expect(icons.every(svg => svg.getAttribute('stroke') === 'currentColor')).toBe(true)
    expect(income.queryByText('AIサブスク')).toBeNull()
    tap('.category-tools button')
    tap('.new-category')
    const picker = screen.getByRole('group', { name: 'アイコンを選択' })
    const primary = picker.querySelector<HTMLElement>('.icon-choices')!
    expect(primary.querySelectorAll('button')).toHaveLength(20)
    expect(within(primary).queryByLabelText('AIサブスクのアイコン')).toBeNull()
    app.input('category-name', 'イベント売上')
    fireEvent.click(screen.getByLabelText('売上のアイコン'))
    tap('.category-actions .dialog-action-primary')
    await flush()
    expect(document.querySelector('#f-cats .active [data-icon="sales"]')).toBeInTheDocument()
    tap('#f-save')
    await flush()
    expect(document.querySelector('#expense-list [data-icon="sales"]')).toBeInTheDocument()
    expect(app.byId('personal-income')).toHaveTextContent('¥9,200')
    expect(app.mock.writes).toEqual([])
    tap('.ledger-switch button:first-child')
    expect(document.body).not.toHaveTextContent('イベント売上')
  })

  it('定期支出では通常のサブスクとAIを並べ、定期一覧・明細・分析に同じアイコンを出す', async () => {
    const app = await startTestApp()
    tap('[aria-label="定期収支"]')
    tap('.repeat-add')
    const grid = within(app.byId('f-cats')!)
    const general = grid.getByRole('button', { name: 'サブスク' })
    const ai = grid.getByRole('button', { name: 'AIサブスク' })
    expect(general.querySelector('svg')!.innerHTML).not.toBe(ai.querySelector('svg')!.innerHTML)
    fireEvent.click(ai)
    app.input('f-amount', '1800')
    tap('#f-save')
    await flush()
    expect(document.querySelector('.repeat-item [data-icon="aiSubscription"]')).toBeInTheDocument()
    tap('.entry-actions .dialog-action-quiet')
    expect(document.querySelector('#expense-list [data-icon="aiSubscription"]')).toBeInTheDocument()
    expect(app.byId('b-spent')).toHaveTextContent('¥1,800')
    app.selectTab('分析')
    expect(document.querySelector('.legend > .legend-row [data-icon="aiSubscription"]')).toBeInTheDocument()
    tap('.legend > .legend-row')
    expect(screen.getByLabelText('カテゴリで絞り込み')).toHaveValue('aiSubscription')
    expect(app.byId('expense-summary')).toHaveTextContent('1件')
  })

  it('同名の追加カテゴリはIDも選択済みの絵柄も維持し、標準の絵柄に戻しても金額を変えない', async () => {
    const record = { title: '利用料', payer: 'split', date: '2026-12-06', amount: 4100, category: 'custom_tool' }
    const app = await startTestApp({ records: {
      expenses: { test: record },
      settings: { main: { expenseCategories: { custom_tool: { name: 'ＡＩｻﾌﾞｽｸ', icon: 'phone' } } } },
    } })
    tap('#fab')
    app.input('f-repeat', 'monthly')
    expect(document.querySelector('[data-pick="custom_tool"] [data-icon="phone"]')).toBeInTheDocument()
    expect(document.querySelector('[data-pick="aiSubscription"]')).toBeNull()
    tap('.category-tools button')
    fireEvent.click(screen.getByText('ＡＩｻﾌﾞｽｸ'))
    tap('.reset-icon')
    expect(screen.getByLabelText('AIサブスクのアイコン')).toHaveAttribute('aria-pressed', 'true')
    tap('.category-actions .dialog-action-primary')
    await flush()
    expect(app.mock.records.settings.get('main')?.expenseCategories?.custom_tool).toMatchObject({
      name: 'ＡＩｻﾌﾞｽｸ', icon: 'aiSubscription',
    })
    expect(app.mock.records.expenses.get('test')).toEqual(record)
    expect(app.byId('b-spent')).toHaveTextContent('¥4,100')
  })

  it('既存の定期支出を開いても、選択中の分類を保ったままAIサブスクを選べる', async () => {
    const app = await startTestApp({ records: { settings: { main: {
      expenseCategories: { custom_fees: { name: '月額料金' } },
      recurring: { plan: {
        frequency: 'monthly', revision: 1, ts: 1, endDate: null,
        entry: {
          title: '定額サービス', memo: '', kind: 'expense', category: 'custom_fees', amount: 2300,
          date: '2026-12-01', payer: 'wataru', splitMode: null,
          splitAmtWataru: null, splitAmtYuna: null, splitPctWataru: null,
        },
      } },
    } } } })
    tap('[aria-label="定期収支"]')
    tap('.repeat-item')
    expect(document.querySelector('#f-cats .active')).toHaveTextContent('月額料金')
    expect(screen.getByText('すべてのカテゴリ', { exact: false })).toHaveAttribute('aria-expanded', 'false')
    tap('[data-pick="aiSubscription"]')
    tap('#f-save')
    await flush()
    expect(document.querySelector('.repeat-item [data-icon="aiSubscription"]')).toBeInTheDocument()
    expect(app.byId('expense-list')).toHaveTextContent('月額料金')
    expect(app.byId('b-spent')).toHaveTextContent('¥2,300')
  })

  it('設定から収入を選ぶと収入用の候補が先頭になり、支出用の絵柄も選択できる', async () => {
    const app = await startTestApp()
    app.selectTab('設定')
    tap('.category-settings summary')
    tap('.new-category')
    fireEvent.click(within(screen.getByRole('group', { name: 'カテゴリの種類' })).getByText('収入'))
    expect(screen.getByLabelText('給与のアイコン')).toHaveAttribute('aria-pressed', 'true')
    tap('.category-actions .dialog-action-primary')
    expect(screen.getByRole('alert')).toHaveTextContent('カテゴリ名')
    expect(app.byId('category-name')).toHaveFocus()
    app.input('category-name', '原稿料')
    expect(screen.queryByRole('alert')).toBeNull()
    tap('.more-icons summary')
    fireEvent.click(screen.getByLabelText('勉強のアイコン'))
    tap('.category-actions .dialog-action-primary')
    await flush()
    const custom = app.mock.records.settings.get('main')!.expenseCategories!
    expect(Object.values(custom)).toMatchObject([{ name: '原稿料', kind: 'income', icon: 'study' }])
  })

  it('既存の名前・絵柄を引き継ぎ、全角・半角で検索でき、別の支出のメモからは再分類しない', () => {
    const categories = readCategories({
      custom_resale: { name: 'ﾌﾘﾏ', kind: 'income', icon: 'gift' },
      custom_ai: { name: 'ＡＩｻﾌﾞｽｸ' },
      custom_extra: { name: '謝礼', kind: 'income', icon: 'benefit' },
    })
    for (const personal of [true, false]) {
      const income = inputCategories(categories, 'income', personal)
      expect(income.filter(c => c.name.normalize('NFKC') === 'フリマ')).toMatchObject([{ id: 'custom_resale', icon: 'gift' }])
      expect(income.find(c => c.id === 'custom_extra')?.icon).toBe('benefit')
      const spending = inputCategories(categories, 'expense', personal, undefined, true)
      expect(spending.slice(0, 8).find(c => c.id === 'custom_ai')?.icon).toBe('aiSubscription')
      expect(spending.some(c => c.id === 'aiSubscription')).toBe(false)
    }
    const expense = { id: 'x', date: '2026-12-06', amount: 500, category: 'aiSubscription', title: '', memo: '', payer: 'split' }
    const rows = [expense, { ...expense, id: 'y', category: 'subscription', memo: 'AI' }]
    for (const query of ['AIサブスク', 'ＡＩｻﾌﾞｽｸ', 'AIｻﾌﾟｽｸ']) {
      expect(filterExpenses(rows, CATEGORIES, { ...filtersForMonth('2026-12'), query })).toEqual([expense])
    }
    expect(rows[1].category).toBe('subscription')
  })
})
