import { catById } from './constants'
import { monthKeyOf, pad } from './format'
import { isExpense } from './money'
import type { Expense, ExpenseCategory } from './types'

export function categoryTotals(entries: readonly Expense[], categories: readonly ExpenseCategory[]) {
  const sums = new Map<string, number>()
  for (const entry of entries) {
    const id = catById(entry.category, categories).id
    sums.set(id, (sums.get(id) ?? 0) + (Number(entry.amount) || 0))
  }
  return categories.filter(c => sums.has(c.id))
    .map(cat => ({ cat, value: sums.get(cat.id)! }))
    .filter(p => p.value > 0)
    .sort((a, b) => b.value - a.value)
}

export interface SavingsRow {
  month: string
  change: number
  balance: number
}

// Savings here are the running sum of recorded income less spending, independent of budget rules.
// Months without transactions carry the previous balance, including across a year boundary.
export function savingsForYear(entries: readonly Expense[], year: string, currentMonth: string): SavingsRow[] {
  const changes = new Map<string, number>()
  let opening = 0
  let first = ''
  let last = currentMonth
  for (const entry of entries) {
    const month = monthKeyOf(entry.date)
    const change = (Number(entry.amount) || 0) * (isExpense(entry) ? -1 : 1)
    if (!first || month < first) first = month
    if (month > last) last = month
    if (month < year + '-01') opening += change
    else if (month.startsWith(year + '-')) changes.set(month, (changes.get(month) ?? 0) + change)
  }
  if (!first) return []
  const rows: SavingsRow[] = []
  let balance = opening
  for (let i = 1; i <= 12; i++) {
    const month = year + '-' + pad(i)
    if (month < first || month > last) continue
    const change = changes.get(month) ?? 0
    balance += change
    rows.push({ month, change, balance })
  }
  return rows
}
