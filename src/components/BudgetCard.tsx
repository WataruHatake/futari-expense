import { budgetPeriod, policyForMonth } from '@/lib/budget'
import { currentMonthKey, daysInMonth, monthShort, yen } from '@/lib/format'
import { spentInMonth, splitByRatio } from '@/lib/money'
import type { BudgetPolicy, Expense } from '@/lib/types'

import { IconChevronRight, IconOk, IconWarn } from './Icons'

interface BudgetCardProps {
  viewMonth: string
  expenses: readonly Expense[]
  budgetPolicies: readonly BudgetPolicy[]
  now?: Date
  onGotoSettings?: () => void
}

function UsageRing({ percent, pace }: { percent: number; pace?: number }) {
  const usage = Math.floor(percent)
  const fraction = Math.min(1, percent / 100)
  const length = 2 * Math.PI * 43
  return (
    <div className="usage-ring" id="b-pct">
      <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" strokeWidth="11">
        <circle cx="50" cy="50" r="43" stroke="var(--field)" />
        {fraction > 0 && (
          <circle
            id="b-bar"
            cx="50" cy="50" r="43"
            stroke="currentColor"
            strokeLinecap="round"
            strokeDasharray={length}
            strokeDashoffset={length * (1 - fraction)}
            transform="rotate(-90 50 50)"
          />
        )}
        {pace !== undefined && (
          <path
            d="M50 1v12"
            stroke="var(--ink-2)"
            strokeWidth="2"
            strokeLinecap="round"
            transform={`rotate(${pace * 360} 50 50)`}
          />
        )}
      </svg>
      <span>使用率</span>
      <b>{usage.toLocaleString('ja-JP')}%</b>
    </div>
  )
}

export function BudgetCard({ viewMonth, expenses, budgetPolicies, now = new Date(), onGotoSettings }: BudgetCardProps) {
  const cur = currentMonthKey(now)
  const policy = policyForMonth(budgetPolicies, viewMonth)
  const { carryIn, savings } = budgetPeriod(budgetPolicies, expenses, viewMonth, cur)
  const goal = policy.budget + carryIn
  const spent = spentInMonth(expenses, viewMonth)
  const remaining = goal - spent
  const shares = splitByRatio(policy.budget, policy.ratio)
  const month = viewMonth === cur ? '今月' : monthShort(viewMonth)

  const pace = viewMonth === cur ? now.getDate() / daysInMonth(viewMonth) : undefined

  const breakdown = (
    <div className="budget-breakdown">
      <div>目標金額 <b>{yen(policy.budget)}</b></div>
      <div id="budget-contributions">
        <span>わたる <b>{yen(shares.wataru)}</b></span>
        <span>ゆな <b>{yen(shares.yuna)}</b></span>
      </div>
      {carryIn > 0 && <div>前月からの持ち越し <b>＋{yen(carryIn)}</b></div>}
      {policy.leftoverMode === 'save' && <div>貯金累計 <b>{yen(savings)}</b></div>}
      <div>余った分は{policy.leftoverMode === 'save' ? '貯金' : '翌月へ持ち越し'}</div>
      {onGotoSettings && pace !== undefined && (
        <div>今月の経過率 <b>{Math.floor(pace * 100)}%</b></div>
      )}
      {onGotoSettings && (
        <button type="button" onClick={onGotoSettings}>予算を変更する <IconChevronRight /></button>
      )}
    </div>
  )

  // While editing a draft, keep the applied amounts available for comparison.
  if (!onGotoSettings) {
    if (!policy.month) return <p className="sub mt-2">適用中の予算はありません。</p>
    return (
      <details className="saved-budget">
        <summary>適用中の予算 <b id="b-goal">{yen(goal)}</b><IconChevronRight /></summary>
        {breakdown}
      </details>
    )
  }

  if (!goal) {
    return (
      <section className="budget-card" aria-label={month + 'の予算'} id="budget-unset">
        <h2>{month}の支出</h2>
        <b className="balance" id="b-spent">{yen(spent)}</b>
        <p className="sub">{policy.month ? '目標金額は0円です。支出は記録できます。' : '予算を設定すると、使える残りの金額がわかります。'}</p>
        <button type="button" id="btn-goto-settings" onClick={onGotoSettings}>目標金額を設定する <IconChevronRight /></button>
      </section>
    )
  }

  const pct = (spent / goal) * 100
  const projected = pace ? Math.round(spent / pace) : 0
  const over = remaining < 0
  const atRisk = projected > goal
  const nearLimit = viewMonth >= cur && pct >= 80
  const tone = over ? 'danger' : nearLimit || atRisk ? 'warn' : 'ok'
  let message = '予算内です'
  if (over) message = '予算を超えています'
  else if (viewMonth < cur && remaining > 0) {
    message = policy.leftoverMode === 'save' ? '残額を貯金しました' : '残額を翌月に持ち越しました'
  } else if (viewMonth === cur && spent > 0) {
    const forecast = `月末予測 ${yen(projected)}`
    message = atRisk
      ? `${forecast}（${yen(projected - goal)}超過の見込み）`
      : forecast + (pct >= 80 ? '（予算の80%以上を使用）' : '（予算内）')
  } else if (!spent) message = 'まだ支出はありません'
  else if (nearLimit) message = '予算の80%以上を使用'

  return (
    <section className={`budget-card ${tone}`} aria-label={month + 'の予算'}>
      <div className={Math.max(goal, spent) >= 1_000_000 || pct >= 1000 ? 'budget-overview long' : 'budget-overview'}>
        <div className="budget-figures">
          <h2>{over ? '予算オーバー' : '残り予算'}</h2>
          <b className="balance" id="b-remain">{yen(Math.abs(remaining))}</b>
          <div className="budget-totals">
            <span>支出 <b id="b-spent">{yen(spent)}</b></span>
            <span>予算 <b id="b-goal">{yen(goal)}</b></span>
          </div>
        </div>
        <UsageRing percent={pct} pace={pace} />
      </div>
      <details className="budget-details">
        <summary>
          <span className="forecast" id="warnings">
            {tone === 'ok' ? <IconOk /> : <IconWarn />}
            <span>{message}</span>
          </span>
          <span className="disclosure-label">内訳 <IconChevronRight /></span>
        </summary>
        {breakdown}
      </details>
    </section>
  )
}
