import { policyForMonth } from '@/lib/budget'
import { CATEGORIES, whoById } from '@/lib/constants'
import { addMonths, monthKeyOf, monthLabel, monthShort, yen } from '@/lib/format'
import { burdenOf, nextContributionText, spentInMonth } from '@/lib/money'
import type { BudgetPolicy, Expense } from '@/lib/types'

interface AnalysisPanelProps {
  viewMonth: string
  expenses: readonly Expense[]
  budgetPolicies: readonly BudgetPolicy[]
}

export function AnalysisPanel({ viewMonth, expenses, budgetPolicies }: AnalysisPanelProps) {
  const list = expenses.filter((e) => monthKeyOf(e.date) === viewMonth)
  const total = list.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)

  // Category breakdown
  const byCat: Record<string, number> = {}
  for (const e of list) {
    byCat[e.category] = (byCat[e.category] || 0) + (Number(e.amount) || 0)
  }
  const parts = CATEGORIES.filter((c) => byCat[c.id] > 0)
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

  // 6-month trend bars
  const months: string[] = []
  for (let i = 5; i >= 0; i--) months.push(addMonths(viewMonth, -i))
  const goals = months.map((m) => policyForMonth(budgetPolicies, m).budget)
  const totals = months.map((m) => spentInMonth(expenses, m))
  const maxV = Math.max(...totals, ...goals, 1)
  const hasAnyGoal = goals.some((g) => g > 0)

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
                    <span>{p.cat.name}</span>
                    <span className="amt">{yen(p.value)}</span>
                    <span className="pct">{Math.round((p.value / total) * 100)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <h2 className="app-h2">6か月の支出推移</h2>
        <ul id="bars-area">
          {months.map((m, idx) => (
            <li className="trend-row" key={m}>
              <span>{monthShort(m)}</span>
              <div className="trend-track">
                <span style={{ width: `${(totals[idx] / maxV) * 100}%` }} />
                {goals[idx] > 0 && (
                  <i style={{ left: `${(goals[idx] / maxV) * 100}%` }} title={`目標 ${yen(goals[idx])}`}>
                    <span className="sr-only">{monthLabel(m)}の目標 {yen(goals[idx])}</span>
                  </i>
                )}
              </div>
              <b>{yen(totals[idx])}</b>
            </li>
          ))}
        </ul>
        {hasAnyGoal && <p className="small mt-2">破線は各月の目標金額です。</p>}
      </div>
    </section>
  )
}
