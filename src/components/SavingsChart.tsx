import { useLayoutEffect, useRef } from 'react'

import type { SavingsRow } from '@/lib/analysis'
import { amountInYen, monthLabel, monthShort } from '@/lib/format'
import { IconChevronRight } from './Icons'

interface Props {
  rows: readonly SavingsRow[]
  onMonth: (month: string) => void
}

export function SavingsChart({ rows, onMonth, accountMonth }: Props & { accountMonth?: string }) {
  const chart = useRef<HTMLDivElement>(null)
  const account = accountMonth !== undefined
  const label = account ? '共同口座の残高' : '貯金額'
  const high = Math.max(0, ...rows.map(row => row.balance))
  const low = Math.min(0, ...rows.map(row => row.balance))
  const scale = high - low || 1
  const baseline = -low / scale * 100
  const last = rows.at(-1)

  useLayoutEffect(() => {
    const plot = chart.current
    if (!plot) return
    const active = plot.querySelector('[aria-pressed="true"]')
    if (!active) plot.scrollLeft = plot.scrollWidth
    else {
      const bounds = plot.getBoundingClientRect()
      const bar = active.getBoundingClientRect()
      if (bar.left < bounds.left) plot.scrollLeft += bar.left - bounds.left
      if (bar.right > bounds.right) plot.scrollLeft += bar.right - bounds.right
    }
  }, [last?.month, accountMonth])

  return (
    <div className="savings-panel">
      <h2 className="sr-only">月ごとの{label}</h2>
      {last ? (
        <div className="savings-plot" ref={chart} role="group" aria-label={label + 'の推移'}>
          {rows.map(({ month, balance }) => {
            const height = Math.abs(balance) / scale * 100
            const negative = balance < 0
            const bottom = negative ? baseline - height : baseline
            return (
              <button key={month} type="button" className={negative ? 'saving-month below' : 'saving-month'}
                aria-pressed={account ? month === accountMonth : undefined}
                onClick={() => onMonth(month)} aria-label={monthLabel(month) + 'の' + label + ' ' + amountInYen(balance) + '、明細を表示'}>
                <span className="saving-scale">
                  <span className="saving-baseline" style={{ bottom: baseline + '%' }} />
                  <span className="saving-bar" style={{ bottom: bottom + '%', height: height + '%' }} />
                  <span className="saving-value" style={{ bottom: (negative ? bottom : bottom + height) + '%' }}>
                    {amountInYen(balance)}
                  </span>
                </span>
                <span className="saving-tick">{monthShort(month)}</span>
              </button>
            )
          })}
        </div>
      ) : <p className="chart-empty">この年に表示できる{label}はありません。</p>}
      {!account && <p className="savings-caption">記録開始からの累計（収入 − 支出）</p>}
    </div>
  )
}

export function SavingsList({ rows, onMonth }: Props) {
  return (
    <div className="savings-list">
      {[...rows].reverse().map(({ month, balance, change }) => (
        <button key={month} type="button" className="savings-row" onClick={() => onMonth(month)}>
          <span>{monthShort(month)}</span>
          <span>
            {amountInYen(balance)}
            <small>前月比 {change > 0 ? '＋' : ''}{amountInYen(change)}</small>
          </span>
          <IconChevronRight />
        </button>
      ))}
    </div>
  )
}
