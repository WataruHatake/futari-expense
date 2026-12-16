import { policyForMonth } from '@/lib/budget'
import { catById, whoById } from '@/lib/constants'
import { monthKeyOf, yen } from '@/lib/format'
import { burdenOf, nextContributionText } from '@/lib/money'
import type { ExpenseCategory } from '@/lib/types'

import { TrendChart, type TrendChartProps } from './TrendChart'

interface AnalysisPanelProps extends TrendChartProps {
  categories: readonly ExpenseCategory[]
}

export function AnalysisPanel({ categories, ...trend }: AnalysisPanelProps) {
  const { expenses, viewMonth, budgetPolicies } = trend
  const list = expenses.filter((e) => monthKeyOf(e.date) === viewMonth)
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
  const burden = { wataru: 0, yuna: 0 }
  for (const e of list) {
    const b = burdenOf(e)
    burden.wataru += b.wataru
    burden.yuna += b.yuna
  }
  const wataruPercent = total ? Math.round((burden.wataru / total) * 100) : 0
  const ratio = policyForMonth(budgetPolicies, viewMonth).ratio

  return (
    <section id="panel-analysis" className="panel">
      <div className="card">
        <h2 className="app-h2">ふたりの負担額</h2>
        <div id="burden-area">
          {(['wataru', 'yuna'] as const).map((id) => {
            const person = whoById(id)
            return (
              <div key={id} className="burden-row">
                <div className="burden-head">
                  <span>
                    {person.name}
                    {total > 0 && <small>{id === 'wataru' ? wataruPercent : 100 - wataruPercent}%</small>}
                  </span>
                  <b>{yen(burden[id])}</b>
                </div>
                <div className="bar-track">
                  <div className="bar-fill" style={{ background: person.color, width: `${(burden[id] / (total || 1)) * 100}%` }} />
                </div>
              </div>
            )
          })}
          <div className="contribution-guide">
            <b>
              目標　わたる {ratio.wataru}：ゆな {ratio.yuna}
            </b>
            <br />
            {nextContributionText(burden, ratio)}
          </div>
        </div>
      </div>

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
                  <div key={p.cat.id} className="legend-row">
                    <span className="cat-dot" style={{ background: p.cat.color }} />
                    <span>{p.cat.emoji} {p.cat.name}</span>
                    <span className="amt">{yen(p.value)}</span>
                    <span className="pct">{Math.round((p.value / total) * 100)}%</span>
                  </div>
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
