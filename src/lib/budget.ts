import { addMonths, monthKeyOf } from './format'
import { isExpense, validRatio } from './money'
import type { BudgetPolicy, Expense, SettingsDoc, SettingsPolicyRecord } from './types'

export function readBudgetPolicies(
  settings: SettingsDoc,
  expenses: readonly Pick<Expense, 'date' | 'kind'>[],
  currentMonth: string,
): BudgetPolicy[] {
  const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/
  const history: Record<string, SettingsPolicyRecord | null | undefined> = Object.assign(
    {},
    settings.budgetHistory,
  )
  // Existing installations have a single budget. Keep it as their first effective policy.
  if (settings.budget != null) {
    let start = settings.startMonth ?? ''
    if (!validMonth.test(start)) {
      start = currentMonth
      for (const expense of expenses) {
        if (!isExpense(expense)) continue
        const month = monthKeyOf(expense.date)
        if (validMonth.test(month) && month < start) start = month
      }
    }
    if (!history[start]) history[start] = settings
  }
  return Object.keys(history)
    .filter((month) => {
      const rec = history[month]
      return (
        validMonth.test(month) &&
        rec != null &&
        Number.isSafeInteger(Number(rec.budget)) &&
        Number(rec.budget) >= 0
      )
    })
    .sort()
    .map((month) => {
      const record = history[month]!
      return {
        month,
        budget: Number(record.budget),
        leftoverMode: record.leftoverMode === 'save' ? 'save' : 'carry',
        ratio: validRatio(record.ratio) ? record.ratio : { wataru: 1, yuna: 1 },
      }
    })
}

export function policyForMonth(
  policies: readonly BudgetPolicy[],
  month: string,
): Omit<BudgetPolicy, 'month'> & { month?: string } {
  for (let i = policies.length - 1; i >= 0; i--) {
    if (policies[i].month <= month) return policies[i]
  }
  return { budget: 0, leftoverMode: 'carry', ratio: { wataru: 1, yuna: 1 } }
}

export function budgetPeriod(
  policies: readonly BudgetPolicy[],
  expenses: readonly Pick<Expense, 'date' | 'amount' | 'kind'>[],
  selectedMonth: string,
  currentMonth: string,
): { carryIn: number; savings: number } {
  const result = { carryIn: 0, savings: 0 }
  if (!policies.length) return result
  const spending: Record<string, number> = {}
  for (const expense of expenses) {
    if (!isExpense(expense)) continue
    const month = monthKeyOf(expense.date)
    spending[month] = (spending[month] || 0) + (Number(expense.amount) || 0)
  }
  let carry = 0
  let index = 0
  for (
    let month = policies[0].month;
    month <= selectedMonth && month <= currentMonth;
    month = addMonths(month, 1)
  ) {
    if (policies[index + 1] && policies[index + 1].month === month) index++
    if (month === selectedMonth) result.carryIn = carry
    if (month === currentMonth) break
    const policy = policies[index]
    const left = Math.max(0, policy.budget + carry - (spending[month] || 0))
    if (policy.leftoverMode === 'save') result.savings += left
    carry = policy.leftoverMode === 'carry' ? left : 0
  }
  return result
}
