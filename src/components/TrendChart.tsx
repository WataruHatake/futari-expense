import { useState } from 'react'

import { policyForMonth } from '@/lib/budget'
import { addMonths, monthKeyOf, monthLabel, monthShort, shortYen, yen } from '@/lib/format'
import { isExpense } from '@/lib/money'
import type { BudgetPolicy, DisplayPreferences, Expense } from '@/lib/types'

type TrendPreferences = Pick<DisplayPreferences, 'trendMonths' | 'trendDirection'>
export interface TrendChartProps {
  viewMonth: string
  expenses: readonly Expense[]
  budgetPolicies: readonly BudgetPolicy[]
  preferences: TrendPreferences
  onChangeTrend: (patch: Partial<TrendPreferences>) => void
}

type MonthTotal = { month: string; total: number; goal: number }

function VerticalBars({ rows, scale }: { rows: MonthTotal[]; scale: number }) {
  const [selection, setSelection] = useState('')
  const current = rows.find(row => row.month === selection) ?? rows[rows.length - 1]
  const compact = rows.length > 6
  return (
    <>
      <div className="trend-detail" aria-live="polite">
        <span>{monthLabel(current.month)}</span>
        <b>{yen(current.total)}</b>
        {current.goal > 0 && <span className="small">目標 {yen(current.goal)}</span>}
      </div>
      <div className="trend-columns" role="group" aria-label="各月の支出額">
        <div className="trend-axis" aria-hidden="true">
          <span>{shortYen(scale)}</span>
          <span>{shortYen(scale / 2)}</span>
          <span>0</span>
        </div>
        {rows.map(({ month, total, goal }) => (
          <button type="button" key={month} aria-pressed={current.month === month} onClick={() => setSelection(month)}
            aria-label={monthLabel(month) + 'の支出 ' + yen(total) + (goal ? '、目標 ' + yen(goal) : '')}>
            <span className="trend-column">
              <span style={{ height: (total / scale) * 100 + '%' }} />
              {goal > 0 && <i style={{ bottom: (goal / scale) * 100 + '%' }} />}
            </span>
            <span className="trend-tick">{compact ? Number(month.slice(-2)) : monthShort(month)}</span>
          </button>
        ))}
      </div>
    </>
  )
}

function monthNumber(key: string) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(key)) return NaN
  return Number(key.slice(0, 4)) * 12 + Number(key.slice(-2))
}

export function TrendChart({ viewMonth, expenses, budgetPolicies, preferences, onChangeTrend }: TrendChartProps) {
  const { trendDirection, trendMonths } = preferences
  const [range, setRange] = useState<{ start: string; end: string } | null>(null)
  const start = range ? range.start : addMonths(viewMonth, 1 - trendMonths)
  const end = range ? range.end : viewMonth
  const count = monthNumber(end) - monthNumber(start) + 1
  const error = !Number.isFinite(count) ? '開始月と終了月を選んでください。'
    : count < 1 ? '終了月は開始月以降にしてください。'
    : count > 120 ? '一度に表示できる期間は10年までです。' : ''

  const totals = new Map<string, number>()
  for (const expense of expenses) {
    if (!isExpense(expense)) continue
    const month = monthKeyOf(expense.date)
    totals.set(month, (totals.get(month) ?? 0) + (Number(expense.amount) || 0))
  }
  const rows = Array.from({ length: error ? 0 : count }, (_, index) => {
    const month = addMonths(start, index)
    return { month, total: totals.get(month) ?? 0, goal: policyForMonth(budgetPolicies, month).budget }
  })
  const max = Math.max(1, ...rows.map(row => Math.max(row.total, row.goal)))
  const step = Math.max(2, 10 ** Math.floor(Math.log10(max)) / 2)
  const scale = Math.ceil(max * 1.06 / step) * step
  // Keep all labels on screen, with a common scale across years.
  const groups = Array.from({ length: Math.ceil(rows.length / 12) }, (_, i) => rows.slice(i * 12, i * 12 + 12))

  return (
    <div className="card trend-card">
      <div className="trend-heading">
        <h2 className="app-h2">支出推移</h2>
        <div className="static-options" role="group" aria-label="グラフの向き">
          {(['horizontal', 'vertical'] as const).map(direction => (
            <label key={direction}>
              <input type="radio" className="sr-only" name="trend-direction" value={direction}
                checked={trendDirection === direction} onChange={() => onChangeTrend({ trendDirection: direction })} />
              <span>{direction === 'vertical' ? '縦棒' : '横棒'}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="static-options" role="group" aria-label="表示期間">
        {([3, 6, 12] as const).map(months => (
          <label key={months}>
            <input type="radio" className="sr-only" name="trend-period" value={months}
              checked={!range && months === trendMonths}
              onChange={() => { setRange(null); onChangeTrend({ trendMonths: months }) }} />
            <span>{months}か月</span>
          </label>
        ))}
        <label>
          <input type="radio" className="sr-only" name="trend-period" value="custom"
            checked={!!range} onChange={() => setRange({ start, end })} />
          <span>指定</span>
        </label>
      </div>
      {range ? (
        <div className="field trend-range">
          <label>開始月<input id="trend-start" type="month" value={start}
            onChange={event => setRange({ ...range, start: event.target.value })} /></label>
          <label>終了月<input id="trend-end" type="month" value={end}
            onChange={event => setRange({ ...range, end: event.target.value })} /></label>
        </div>
      ) : <p className="small trend-period">{monthLabel(start)} 〜 {monthLabel(end)}</p>}
      {error && <p role="alert" className="err-text">{error}</p>}
      <div id="bars-area">
        {groups.map(group => (
          <div key={group[0].month}>
            {groups.length > 1 && <h3>{monthLabel(group[0].month)} 〜 {monthLabel(group[group.length - 1].month)}</h3>}
            {trendDirection === 'vertical' ? <VerticalBars rows={group} scale={scale} /> : (
              <ul>
                {group.map(({ month, total, goal }) => (
                  <li className="trend-row" key={month}>
                    <span>{monthShort(month)}</span>
                    <div className="trend-track">
                      <span style={{ width: (total / max) * 100 + '%' }} />
                      {goal > 0 && (
                        <i style={{ left: (goal / max) * 100 + '%' }} title={'目標 ' + yen(goal)}>
                          <span className="sr-only">{monthLabel(month)}の目標 {yen(goal)}</span>
                        </i>
                      )}
                    </div>
                    <b>{yen(total)}</b>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {rows.some(row => row.goal > 0) && <p className="small mt-2">破線は各月の目標金額です。</p>}
    </div>
  )
}
