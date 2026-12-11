import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { budgetPeriod, policyForMonth } from '@/lib/budget'
import { currentMonthKey, daysInMonth, monthShort, yen } from '@/lib/format'
import { spentInMonth, splitByRatio } from '@/lib/money'
import type { BudgetPolicy, Expense } from '@/lib/types'

import { IconOk, IconWarn } from './Icons'

interface BudgetCardProps {
  viewMonth: string
  expenses: readonly Expense[]
  budgetPolicies: readonly BudgetPolicy[]
  now?: Date
  onGotoSettings: () => void
}

export function BudgetCard({ viewMonth, expenses, budgetPolicies, now, onGotoSettings }: BudgetCardProps) {
  const effectiveNow = now ?? new Date()
  const cur = currentMonthKey(effectiveNow)
  const policy = policyForMonth(budgetPolicies, viewMonth)
  const baseBudget = policy.budget
  const period = budgetPeriod(budgetPolicies, expenses, viewMonth, cur)
  const carryIn = period.carryIn
  const eff = baseBudget + carryIn

  const title = `${viewMonth === cur ? '今月' : monthShort(viewMonth)}の予算`
  const carryText = !eff
    ? ''
    : carryIn > 0
      ? `前月からの持ち越し ${yen(carryIn)} を含む`
      : policy.leftoverMode === 'save'
        ? '余りは貯金にまわす設定です'
        : ''

  const spent = spentInMonth(expenses, viewMonth)
  const remain = eff - spent
  const pct = eff > 0 ? (spent / eff) * 100 : 0
  const shares = splitByRatio(baseBudget, policy.ratio)
  const barClass = `fill${remain < 0 ? ' over' : pct >= 80 ? ' warn' : ''}`

  const warnings: { cls: 'danger' | 'warn' | 'ok'; text: string }[] = []
  if (eff > 0) {
    if (remain < 0) {
      warnings.push({ cls: 'danger', text: `今月の上限を ${yen(-remain)} 超えています。` })
    } else if (viewMonth === cur) {
      const elapsed = effectiveNow.getDate()
      const dim = daysInMonth(viewMonth)
      const projected = elapsed > 0 ? (spent * dim) / elapsed : spent
      if (pct >= 80) {
        warnings.push({ cls: 'warn', text: `上限の80%を超えました。残りは ${yen(remain)} です。` })
      }
      if (spent > 0 && projected > eff) {
        warnings.push({
          cls: 'warn',
          text: `このペースだと月末には約 ${yen(projected)} になり、上限を ${yen(projected - eff)} ほど超える見込みです。`,
        })
      }
      if (!warnings.length && spent > 0) {
        warnings.push({
          cls: 'ok',
          text: `このペースなら月末は約 ${yen(projected)} の見込みで、上限に収まります。`,
        })
      }
    } else if (viewMonth < cur) {
      const left = eff - spent
      if (left > 0) {
        warnings.push({
          cls: 'ok',
          text:
            policy.leftoverMode === 'save'
              ? `この月は ${yen(left)} 余り、貯金にまわしました。`
              : `この月は ${yen(left)} 余り、翌月へ持ち越しました。`,
        })
      }
    }
  }

  return (
    <div className="budget-stage">
      <div className="budget-aura" aria-hidden="true" />
      <GlassCard tint={0.78} className="budget-card" role="region" aria-label="今月の予算">
        <div className="budget-head">
          <span className="budget-title" id="budget-title">
            {title}
          </span>
          <span className="carry-note" id="budget-carry">
            {carryText}
          </span>
        </div>

        {eff > 0 ? (
          <div id="budget-body">
            <div className="budget-nums">
              <div>
                <span className="num-big" id="b-spent">
                  {yen(spent)}
                </span>{' '}
                <span className="num-sub">
                  / <span id="b-goal">{yen(eff)}</span>
                </span>
              </div>
              <div className={`remain${remain < 0 ? ' over' : ''}`} id="b-remain-wrap">
                {remain < 0 ? '超過 ' : '残り '}
                <b id="b-remain">{yen(Math.abs(remain))}</b>
              </div>
            </div>
            <div className="progress">
              <div className={barClass} id="b-bar" style={{ width: `${Math.min(100, pct)}%` }} />
              {viewMonth === cur && (
                <div
                  className="pace"
                  id="b-pace"
                  style={{ left: `${(effectiveNow.getDate() / daysInMonth(viewMonth)) * 100}%` }}
                />
              )}
            </div>
            <div className="budget-meta">
              <span id="b-pct">使用率 {Math.floor(pct)}%</span>
              <span id="b-sub">
                {policy.leftoverMode === 'save'
                  ? `貯金累計 ${yen(period.savings)}`
                  : `目標 ${yen(baseBudget)}${carryIn > 0 ? ` ＋ 持ち越し ${yen(carryIn)}` : ''}`}
              </span>
            </div>
            <p className="sub mt-2 mb-0" id="budget-contributions">
              目標の内訳　わたる {yen(shares.wataru)} ／ ゆな {yen(shares.yuna)}
            </p>
            <div className="warnings" id="warnings">
              {warnings.map((w, idx) => (
                <div key={idx} className={`banner ${w.cls}`}>
                  {w.cls === 'ok' ? <IconOk /> : <IconWarn />}
                  <span>{w.text}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div id="budget-unset">
            <p className="sub mt-2" id="budget-unset-message">
              {policy.month
                ? 'この月の目標金額は0円です。支出は引き続き記録できます。'
                : 'この月の目標金額を設定すると、残額の繰り越しや貯金を計算できます。'}
            </p>
            <GlassButton
              id="btn-goto-settings"
              material="tinted"
              size="md"
              className="glass-primary mt-1"
              onClick={onGotoSettings}
            >
              目標金額を設定する
            </GlassButton>
          </div>
        )}
      </GlassCard>
    </div>
  )
}
