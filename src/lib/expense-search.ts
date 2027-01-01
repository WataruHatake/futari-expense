import { catById, payerName } from './constants'
import { monthKeyOf, parseYen } from './format'
import { isExpense } from './money'
import type { EntryKind, Expense, ExpenseCategory, PayerId } from './types'

export interface ExpenseFilters {
  query: string
  category: string
  payer: PayerId | ''
  month: string // Empty means no individual month selected
  year?: string
  kind?: EntryKind
  recentThrough?: string // Inclusive last day of a rolling year
}

export function filtersForMonth(month: string, category = ''): ExpenseFilters {
  return { query: '', category, payer: '', month }
}

export function filtersForRecentYear(today: string): ExpenseFilters {
  return { ...filtersForMonth(''), recentThrough: today }
}

export function filtersForPeriod(period: string, kind?: EntryKind, category = ''): ExpenseFilters {
  return period.length === 4
    ? { ...filtersForMonth('', category), year: period, kind }
    : { ...filtersForMonth(period, category), kind }
}

// Match kana regardless of the keyboard's width and hiragana/katakana mode.
function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
    .replaceAll('さぷすく', 'さぶすく')
}

export function filterExpenses(
  expenses: readonly Expense[],
  categories: readonly ExpenseCategory[],
  filters: ExpenseFilters,
) {
  const through = filters.recentThrough
  // Compare ISO dates directly so a leap day does not roll forward into March.
  const after = through && String(Number(through.slice(0, 4)) - 1) + through.slice(4)
  const terms = normalize(filters.query).split(/\s+/).filter(Boolean)
    .map(text => ({ text, amount: parseYen(text, 1) }))
  return expenses.filter(expense => {
    if (through && after && (expense.date <= after || expense.date > through)) return false
    if (filters.year && expense.date.slice(0, 4) !== filters.year) return false
    if (filters.month && monthKeyOf(expense.date) !== filters.month) return false
    if (filters.kind && isExpense(expense) !== (filters.kind === 'expense')) return false
    if (filters.payer && expense.payer !== filters.payer) return false
    if (!terms.length && !filters.category) return true
    const category = catById(expense.category, categories)
    if (filters.category && category.id !== filters.category &&
        !(category.aliases && Object.hasOwn(category.aliases, filters.category))) return false
    if (!terms.length) return true
    const text = normalize([
      expense.title, expense.memo, category.name, category.aliases?.[expense.category], category.emoji, payerName(expense.payer),
      expense.kind === 'income' ? '収入' : '支出',
      expense.excludeFromRatio && expense.kind !== 'income' ? 'おごり 奢り' : '',
    ].join(' '))
    return terms.every(term => text.includes(term.text) || (term.amount != null && term.amount === Number(expense.amount)))
  })
}
