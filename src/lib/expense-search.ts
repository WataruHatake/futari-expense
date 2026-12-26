import { catById, payerName } from './constants'
import { monthKeyOf, parseYen } from './format'
import type { Expense, ExpenseCategory, PayerId } from './types'

export interface ExpenseFilters {
  query: string
  category: string
  payer: PayerId | ''
  month: string // Empty means no individual month selected
  recentThrough?: string // Inclusive last day of a rolling year
}

export function filtersForMonth(month: string, category = ''): ExpenseFilters {
  return { query: '', category, payer: '', month }
}

export function filtersForRecentYear(today: string): ExpenseFilters {
  return { ...filtersForMonth(''), recentThrough: today }
}

// Match kana regardless of the keyboard's width and hiragana/katakana mode.
function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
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
    if (filters.month && monthKeyOf(expense.date) !== filters.month) return false
    if (filters.payer && expense.payer !== filters.payer) return false
    if (!terms.length && !filters.category) return true
    const category = catById(expense.category, categories)
    if (filters.category && category.id !== filters.category) return false
    if (!terms.length) return true
    const text = normalize([
      expense.title, expense.memo, category.name, category.emoji, payerName(expense.payer),
      expense.kind === 'income' ? '収入' : '支出',
      expense.excludeFromRatio && expense.kind !== 'income' ? 'おごり 奢り' : '',
    ].join(' '))
    return terms.every(term => text.includes(term.text) || (term.amount != null && term.amount === Number(expense.amount)))
  })
}
