import { policyForMonth } from '@/lib/budget'
import { CATEGORIES, whoById } from '@/lib/constants'
import { addMonths, monthKeyOf, monthLabel, monthShort, shortYen, yen } from '@/lib/format'
import { burdenOf, nextContributionText, spentInMonth } from '@/lib/money'
import type { BudgetPolicy, Expense } from '@/lib/types'

interface AnalysisPanelProps {
  viewMonth: string
  expenses: readonly Expense[]
  budgetPolicies: readonly BudgetPolicy[]
}

export function AnalysisPanel({ viewMonth, expenses, budgetPolicies }: AnalysisPanelProps) {
  const monthText = monthLabel(viewMonth)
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
  const W = 640
  const H = 250
  const base = 205
  const top = 30
  const chartH = base - top
  const bw = 62
  const gap = (W - 40 - bw * 6) / 5
  const hasAnyGoal = goals.some((g) => g > 0)

  // Burden per person
  const burden = { wataru: 0, yuna: 0 }
  for (const e of list) {
    const b = burdenOf(e)
    burden.wataru += b.wataru
    burden.yuna += b.yuna
  }
  const bmax = Math.max(burden.wataru, burden.yuna, 1)
  const ratio = policyForMonth(budgetPolicies, viewMonth).ratio

  return (
    <section id="panel-analysis" className="panel">
      <div className="card">
        <h2 className="app-h2">
          カテゴリ別（<span className="ana-month">{monthText}</span>）
        </h2>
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
                  <text x="90" y="84" textAnchor="middle" fontSize="12" fill="var(--ink-3)">
                    合計
                  </text>
                  <text x="90" y="106" textAnchor="middle" fontSize="17" fontWeight="700" fill="var(--ink)">
                    {yen(total)}
                  </text>
                </svg>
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
        <h2 className="app-h2">月ごとの支出推移</h2>
        <div id="bars-area">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            style={{ width: '100%', height: 'auto', display: 'block' }}
            role="img"
            aria-label="月ごとの支出推移グラフ"
          >
            <line x1="12" y1={base} x2={W - 8} y2={base} stroke="var(--line)" strokeWidth="1.5" />
            {months.map((m, idx) => {
              const v = totals[idx]
              const h = Math.max(2, (v / maxV) * chartH)
              const x = 20 + idx * (bw + gap)
              const fill = m === viewMonth ? 'var(--green)' : 'var(--green-pale)'
              const goal = goals[idx]
              const by = goal > 0 ? base - (goal / maxV) * chartH : null
              return (
                <g key={m}>
                  <rect x={x} y={base - h} width={bw} height={h} rx="5" fill={fill} />
                  <text x={x + bw / 2} y={base - h - 8} textAnchor="middle" fontSize="17" fontWeight="700" fill="var(--ink)">
                    {v ? shortYen(v) : '¥0'}
                  </text>
                  <text x={x + bw / 2} y={base + 24} textAnchor="middle" fontSize="15" fill="var(--ink-2)">
                    {monthShort(m)}
                  </text>
                  {by !== null && (
                    <line
                      x1={x}
                      y1={by}
                      x2={x + bw}
                      y2={by}
                      className="budget-target"
                      strokeWidth="1.6"
                      strokeDasharray="6 5"
                    >
                      <title>
                        {monthLabel(m)}の目標 {yen(goal)}
                      </title>
                    </line>
                  )}
                </g>
              )
            })}
          </svg>
          {hasAnyGoal && <p className="small">破線は各月の目標金額です。</p>}
        </div>
      </div>

      <div className="card">
        <h2 className="app-h2">
          払った人（<span className="ana-month">{monthText}</span>）
        </h2>
        <div id="burden-area">
          {(['wataru', 'yuna'] as const).map((id) => {
            const person = whoById(id)
            return (
              <div key={id} className="burden-row">
                <div className="burden-head">
                  <span>{person.name}</span>
                  <b>{yen(burden[id])}</b>
                </div>
                <div className="bar-track">
                  <div className="bar-fill" style={{ background: person.color, width: `${(burden[id] / bmax) * 100}%` }} />
                </div>
              </div>
            )
          })}
          <div className="contribution-guide">
            <b>
              目標の負担比　わたる {ratio.wataru}：ゆな {ratio.yuna}
            </b>
            <br />
            {nextContributionText(burden, ratio)}
          </div>
        </div>
      </div>
    </section>
  )
}
