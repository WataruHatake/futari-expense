import { policyForMonth } from '@/lib/budget'
import { catById, whoById } from '@/lib/constants'
import { monthKeyOf, yen } from '@/lib/format'
import { isExpense, nextContributionText, totalBurden } from '@/lib/money'
import type { ExpenseCategory } from '@/lib/types'

import { CashflowSummary } from './LedgerScope'
import { CategoryIcon, IconChevronRight } from './Icons'
import { TrendChart, type TrendChartProps } from './TrendChart'

interface AnalysisPanelProps extends TrendChartProps {
  personal: boolean
  categories: readonly ExpenseCategory[]
  onSelectCategory: (id: string) => void
}

export function AnalysisPanel({ personal, categories, onSelectCategory, ...trend }: AnalysisPanelProps) {
  const { expenses, viewMonth, budgetPolicies } = trend
  const monthly = expenses.filter((e) => monthKeyOf(e.date) === viewMonth)
  const list = monthly.filter(isExpense)
  const total = list.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)

  // Category breakdown
  const byCat: Record<string, number> = {}
  for (const e of list) {
    const id = catById(e.category, categories).id
    byCat[id] = (byCat[id] || 0) + (Number(e.amount) || 0)
  }
  const parts = categories.filter((c) => byCat[c.id] > 0)
    .map((c) => ({ cat: c, value: byCat[c.id] }))
    .sort((a, b) => b.value - a.value)

  const R = 70
  const C = 2 * Math.PI * R
  let offset = 0
  const donutSegs = parts.map((p) => {
    const len = (p.value / total) * C
    const seg = { ...p, len, offset }
    offset += len
    return seg
  })

  // Burden per person
  const burden = totalBurden(list)
  const included = burden.wataru + burden.yuna
  const excluded = total - included
  const wataruPercent = included ? Math.round((burden.wataru / included) * 100) : 0
  const ratio = policyForMonth(budgetPolicies, viewMonth).ratio

  return (
    <section id="panel-analysis" className="panel">
      {(personal || monthly.some(e => !isExpense(e))) && <CashflowSummary entries={monthly} label="月間収支" />}
      {!personal && <div className="card">
        <h2 className="app-h2">ふたりの負担額</h2>
        {excluded > 0 && <p className="sub" id="burden-excluded">
          対象 {yen(included)} ／ おごり {yen(excluded)} を除外
        </p>}
        <div id="burden-area">
          {(['wataru', 'yuna'] as const).map((id) => {
            const person = whoById(id)
            return (
              <div key={id} className="burden-row">
                <div className="burden-head">
                  <span>
                    {person.name}
                    {included > 0 && <small>{id === 'wataru' ? wataruPercent : 100 - wataruPercent}%</small>}
                  </span>
                  <b>{yen(burden[id])}</b>
                </div>
                <div className="bar-track">
                  <div className="bar-fill" style={{ background: person.color, width: `${(burden[id] / (included || 1)) * 100}%` }} />
                </div>
              </div>
            )
          })}
          <div className="contribution-guide">
            <b>
              目標　わたる {ratio.wataru}：ゆな {ratio.yuna}
            </b>
            <br />
            {!included && excluded ? 'この月は負担比の対象になる支出がありません。' : nextContributionText(burden, ratio)}
          </div>
        </div>
      </div>}

      <div className="card">
        <h2 className="app-h2">カテゴリ別の支出</h2>
        <div id="donut-area">
          {!total ? (
            <p className="sub">この月の支出がまだないため、グラフは表示されません。</p>
          ) : (
            <div className="donut-flex">
              <div className="donut-box">
                <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label="カテゴリ別支出の円グラフ">
                  <circle cx="90" cy="90" r={R} fill="none" stroke="var(--green-wash)" strokeWidth="26" />
                  {donutSegs.map((s) => (
                    <circle
                      key={s.cat.id}
                      cx="90"
                      cy="90"
                      r={R}
                      fill="none"
                      stroke={s.cat.color}
                      strokeWidth="26"
                      strokeDasharray={`${Math.max(0, s.len - 2)} ${C - s.len + 2}`}
                      strokeDashoffset={-s.offset}
                      transform="rotate(-90 90 90)"
                    />
                  ))}
                </svg>
                <div className={total >= 1_000_000 ? 'donut-total long' : 'donut-total'}>
                  合計 <b>{yen(total)}</b>
                </div>
              </div>
              <div className="legend">
                {parts.map((p) => (
                  <button key={p.cat.id} type="button" className="legend-row" onClick={() => onSelectCategory(p.cat.id)}>
                    <span className="legend-icon" style={{ color: p.cat.color }}><CategoryIcon id={p.cat.id} icon={p.cat.icon} /></span>
                    <span>{p.cat.name}{p.cat.id.startsWith('shared:') && '（ふたり）'}</span>
                    <span className="amt">{yen(p.value)}</span>
                    <span className="pct">{Math.round((p.value / total) * 100)}%</span>
                    <span className="sr-only">の支出履歴を表示</span>
                    <IconChevronRight />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <TrendChart {...trend} />
    </section>
  )
}
