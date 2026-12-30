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

// Include quiet months so zooming and scrolling always move by calendar months.
const validMonth = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/

export function* monthsBetween(first: string, last: string) {
  if (!validMonth.test(first) || !validMonth.test(last)) return
  const index = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5)) - 1
  const end = index(last)
  for (let i = index(first); i <= end; i++) {
    yield Math.floor(i / 12) + '-' + pad(i % 12 + 1)
  }
}

// Accumulate before cropping the chart so the first visible month keeps its opening balance.
export function savingsRows(entries: readonly Expense[], currentMonth: string): SavingsRow[] {
  const changes = new Map<string, number>()
  let first = ''
  let last = currentMonth
  for (const entry of entries) {
    const month = monthKeyOf(entry.date)
    if (!validMonth.test(month)) continue
    const change = (Number(entry.amount) || 0) * (isExpense(entry) ? -1 : 1)
    if (!first || month < first) first = month
    if (month > last) last = month
    changes.set(month, (changes.get(month) ?? 0) + change)
  }
  const rows: SavingsRow[] = []
  let balance = 0
  for (const month of monthsBetween(first, last)) {
    const change = changes.get(month) ?? 0
    balance += change
    rows.push({ month, change, balance })
  }
  return rows
}
