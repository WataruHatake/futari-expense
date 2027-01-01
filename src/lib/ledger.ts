import { isCustomCategory } from './categories'
import { monthKeyOf, yen } from './format'
import { burdenOf, isExpense } from './money'
import type { Expense, ExpenseCategory, ExpenseWriteInput, PersonalEntry, PersonalInput, PersonId, RawExpense, SharedLabel } from './types'

export function normalizeExpenses(raw: readonly RawExpense[] | null | undefined): Expense[] {
  return (raw || []).map((e) => {
    if (typeof e.title === 'string') return { ...e, title: e.title, memo: e.memo == null ? '' : String(e.memo) }
    // Entries saved before the title field used the memo as their title.
    return { ...e, title: e.memo == null ? '' : String(e.memo), memo: '' }
  })
}

export function sortExpenses(expenses: readonly Expense[]): Expense[] {
  return [...expenses].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return (b.ts || 0) - (a.ts || 0)
  })
}

/** A shared row in a personal ledger is a projection, never a second stored entry. */
export type LedgerItem = Expense & { sharedTotal?: number }

export function personalInput({ date, amount, title, memo, category, kind }: ExpenseWriteInput): PersonalInput {
  return { date, amount, title, memo, category, kind: kind === 'income' ? 'income' : 'expense' }
}

export function personalLedger(
  entries: readonly PersonalEntry[],
  shared: readonly Expense[],
  member: PersonId,
  labels?: Readonly<Record<string, SharedLabel>>,
): LedgerItem[] {
  const items: LedgerItem[] = entries.map(entry => ({ ...entry, payer: member }))
  for (const entry of shared) {
    const amount = burdenOf(entry)[member]
    if (amount <= 0) continue
    const label = labels?.[entry.id]
    // A reclassified or renamed payment should follow its updated shared description.
    const own = label?.member === member && label.sourceTitle === entry.title &&
      label.sourceCategory === entry.category && label.sourceKind === (entry.kind ?? 'expense') ? label : undefined
    items.push({
      ...entry,
      id: 'shared:' + entry.id,
      category: own?.category ?? (isCustomCategory(entry.category) ? 'shared:' + entry.category : entry.category),
      title: own?.title ?? entry.title,
      amount,
      sharedTotal: entry.amount,
    })
  }
  return sortExpenses(items)
}

export function personalDisplayCategories(own: readonly ExpenseCategory[], shared: readonly ExpenseCategory[]) {
  // Project shared aliases in their own namespace. The same ID can mean something else privately.
  const local = own.map(c => {
    if (!c.aliases) return c
    const aliases = { ...c.aliases }
    for (const [id, name] of Object.entries(shared.find(s => s.id === c.id)?.aliases ?? {})) {
      if (isCustomCategory(id)) aliases['shared:' + id] = name
    }
    return { ...c, aliases }
  })
  return [...local, ...shared.filter(c => isCustomCategory(c.id)).map(c => ({ ...c, id: 'shared:' + c.id }))]
}

export function cashflow(entries: readonly Pick<Expense, 'kind' | 'amount'>[]) {
  let income = 0, spending = 0
  for (const entry of entries) {
    if (isExpense(entry)) spending += Number(entry.amount) || 0
    else income += Number(entry.amount) || 0
  }
  return { income, spending, balance: income - spending }
}

export function entriesByDate(entries: readonly LedgerItem[], month?: string) {
  const days = new Map<string, LedgerItem[]>()
  for (const entry of entries) {
    if (month && monthKeyOf(entry.date) !== month) continue
    const group = days.get(entry.date)
    if (group) group.push(entry)
    else days.set(entry.date, [entry])
  }
  return days
}

export function signedYen(value: number) {
  return (value > 0 ? '＋' : value < 0 ? '−' : '') + yen(Math.abs(value))
}
