import { catById, payerName, whoById } from './constants'
import { burdenOf, isExpense } from './money'
import { planEndDate } from './plans'
import type { BudgetPolicy, Expense, ExpenseCategory, Plan } from './types'

export function buildAnalysisExport(params: {
  mode: 'demo' | 'firebase' | null
  expenses: readonly Expense[]
  categories?: readonly ExpenseCategory[]
  plans: readonly Plan[]
  budgetPolicies: readonly BudgetPolicy[]
  now?: Date
}) {
  const { mode, expenses, plans, budgetPolicies, now = new Date() } = params
  return {
    schemaVersion: 2,
    exportedAt: now.toISOString(),
    source: mode === 'demo' ? 'demo' : 'shared',
    scope: 'all',
    currency: 'JPY',
    notes: {
      expenses:
        'paidBy は実際の支払額（円）。excludeFromRatio が true のおごりは予算に含め、負担比と追加負担の計算から除外します。',
      incomes: 'ふたりの収入のみ。支出予算・負担比には含みません。個人の記録は出力しません。',
      plans:
        'startDate から endDate 当日までが予定期間。startTime は初日の現地時刻。plannedBudget は予定全体の見積額（円）で、null は未設定。実支出の集計には expenses のみを使う。',
      budgetPolicies:
        'effectiveFrom の月から次の変更月まで monthlyBudget と contributionRatio を適用。月末の余剰金は carry なら翌月へ繰越、save なら貯金。',
    },
    expenses: expenses.filter(isExpense).map((e) => ({
      id: e.id,
      date: e.date,
      amount: Number(e.amount),
      category: catById(e.category, params.categories).name,
      payer: payerName(e.payer),
      paidBy: burdenOf(e),
      excludeFromRatio: e.excludeFromRatio === true,
      title: e.title,
      memo: e.memo || '',
    })),
    incomes: expenses.filter(e => e.kind === 'income').map(e => ({
      id: e.id, date: e.date, amount: e.amount, category: catById(e.category, params.categories).name,
      title: e.title, memo: e.memo, receivedBy: burdenOf(e),
    })),
    plans: plans.map((p) => ({
      id: p.id,
      startDate: p.date,
      endDate: planEndDate(p),
      title: p.title,
      who: whoById(p.who).name,
      startTime: p.time || null,
      plannedBudget: p.plannedBudget == null ? null : p.plannedBudget,
      memo: p.memo || '',
    })),
    budgetPolicies: budgetPolicies.map((p) => ({
      effectiveFrom: p.month,
      monthlyBudget: p.budget,
      leftoverMode: p.leftoverMode,
      contributionRatio: { wataru: p.ratio.wataru, yuna: p.ratio.yuna },
    })),
  }
}
