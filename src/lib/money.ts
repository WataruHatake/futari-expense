import { monthKeyOf, yen } from './format'
import type { BudgetRatio, Expense } from './types'

export function isExpense(entry: Pick<Expense, 'kind'>) {
  return entry.kind !== 'income'
}

export function spentInMonth(expenses: readonly Pick<Expense, 'date' | 'amount' | 'kind'>[], key: string): number {
  let sum = 0
  for (const e of expenses) {
    if (isExpense(e) && monthKeyOf(e.date) === key) sum += Number(e.amount) || 0
  }
  return sum
}

/** 1件の支出について、二人それぞれの負担額を返す（割り勘は指定した割合・金額で配分） */
export function burdenOf(
  e: Pick<Expense, 'amount' | 'payer' | 'splitMode' | 'splitPctWataru' | 'splitAmtWataru'>,
): BudgetRatio {
  const a = Number(e.amount) || 0
  if (e.payer === 'wataru') return { wataru: a, yuna: 0 }
  if (e.payer === 'yuna') return { wataru: 0, yuna: a }
  if (e.splitMode === 'percent' && e.splitPctWataru != null) {
    const pct = Number(e.splitPctWataru) || 0
    // 100円単位と端数を分け、掛け算で安全な整数の範囲を超えないようにする。
    const w = Math.floor(a / 100) * pct + Math.round(((a % 100) * pct) / 100)
    return { wataru: w, yuna: a - w }
  }
  if (e.splitMode === 'amount' && e.splitAmtWataru != null) {
    const w2 = Math.min(Math.max(Number(e.splitAmtWataru) || 0, 0), a)
    return { wataru: w2, yuna: a - w2 }
  }
  const first = Math.ceil(a / 2)
  return { wataru: first, yuna: a - first }
}

export function totalBurden(expenses: readonly Expense[]): BudgetRatio {
  const total = { wataru: 0, yuna: 0 }
  for (const expense of expenses) {
    if (!isExpense(expense) || expense.excludeFromRatio === true) continue
    const share = burdenOf(expense)
    total.wataru += share.wataru
    total.yuna += share.yuna
  }
  return total
}

/** 支出リストに添える割り勘の内訳表記 */
export function splitLabel(
  e: Pick<Expense, 'amount' | 'payer' | 'splitMode' | 'splitPctWataru' | 'splitAmtWataru'>,
): string {
  if (e.payer !== 'split') return ''
  if (e.splitMode === 'percent' && e.splitPctWataru != null) {
    const p = Number(e.splitPctWataru) || 0
    return `わたる${p}%／ゆな${100 - p}%`
  }
  if (e.splitMode === 'amount' && e.splitAmtWataru != null) {
    const b = burdenOf(e)
    return `わたる${yen(b.wataru)}／ゆな${yen(b.yuna)}`
  }
  return '均等'
}

export function validRatio(ratio: unknown): ratio is BudgetRatio {
  if (!ratio || typeof ratio !== 'object') return false
  const r = ratio as Partial<BudgetRatio>
  return (
    Number.isSafeInteger(r.wataru) &&
    (r.wataru as number) >= 0 &&
    Number.isSafeInteger(r.yuna) &&
    (r.yuna as number) >= 0 &&
    ((r.wataru as number) > 0 || (r.yuna as number) > 0)
  )
}

export function splitByRatio(amount: number, ratio: BudgetRatio): BudgetRatio {
  // 整数のまま円単位で四捨五入する。ちょうど半円の端数はわたる側へ。
  const w = BigInt(ratio.wataru)
  const sum = w + BigInt(ratio.yuna)
  const first = Number((BigInt(amount) * w + sum / 2n) / sum)
  return { wataru: first, yuna: amount - first }
}

export function nextContributionText(paid: BudgetRatio, ratio: BudgetRatio): string {
  if (
    !Number.isSafeInteger(paid.wataru) ||
    !Number.isSafeInteger(paid.yuna) ||
    paid.wataru < 0 ||
    paid.yuna < 0
  ) {
    return '支払額を1円単位で集計できないため、目安を表示できません。'
  }
  if (!paid.wataru && !paid.yuna) return 'この月の支出はまだありません。'
  const w = BigInt(ratio.wataru)
  const y = BigInt(ratio.yuna)
  const difference = BigInt(paid.wataru) * y - BigInt(paid.yuna) * w
  if (difference === 0n) return '現在の負担は目標比どおりです。'

  // 多く負担した側の支払額を固定し、もう片方の今後の支出だけで差を埋める。
  const person = difference > 0n ? 'ゆな' : 'わたる'
  const divisor = difference > 0n ? w : y
  if (divisor === 0n) {
    return `今後の支出だけでは目標比にできません。これからは${person}が負担すると近づきます。`
  }
  const gap = difference > 0n ? difference : -difference
  const extra = (gap + divisor / 2n) / divisor
  if (extra === 0n) return '目標比までの追加負担は1円未満です。'
  const exact = gap % divisor === 0n
  return `${person}が今後の支出をあと${exact ? '' : '約'}${extra.toLocaleString('ja-JP')}円分負担すると、${exact ? '目標比になります。' : '目標比に近づきます。'}`
}
