import { useLayoutEffect, useRef, useState } from 'react'

import type { SavingsRow } from '@/lib/analysis'
import { amountInYen, monthLabel, monthShort } from '@/lib/format'
import { DEFAULT_MONTHS, MAX_MONTHS, type savingsWindow } from '@/lib/savings-window'
import { IconChevronLeft, IconChevronRight } from './Icons'
import { useSavingsGesture } from './useSavingsGesture'

interface Props {
  rows: readonly SavingsRow[]
  onMonth: (month: string) => void
}

function periodLabel(first: string, last: string, compact: boolean) {
  if (first === last) return monthLabel(first)
  const sameYear = first.slice(0, 4) === last.slice(0, 4)
  if (compact && !sameYear) return first.replace('-', '.') + '〜' + last.replace('-', '.')
  return monthLabel(first) + '〜' + (sameYear ? monthShort(last) : monthLabel(last))
}

// Give the latest month priority. Nudge the outer labels inwards and skip overlaps.
function labelOffsets(rows: readonly SavingsRow[], width: number, column: number, fraction: number,
  space: number, amounts = false) {
  const offsets = new Map<number, number>()
  let right = width
  for (let i = rows.length - 1; i >= 0; i--) {
    const center = (i + 0.5 - fraction) * column
    if (center < 0 || center > width) continue
    const left = Math.max(0, Math.min(center - space / 2, width - space))
    if (left + space > right) continue
    // In a dense chart a taller neighbouring bar might otherwise cover part of the amount.
    if (amounts && space > column && rows.some(({ balance }, j) => {
      const x = center + (j - i) * column
      const overlaps = x + column * 0.28 > left && x - column * 0.28 < left + space
      return overlaps && (rows[i].balance < 0 ? balance < rows[i].balance : balance > rows[i].balance)
    })) continue
    offsets.set(i, left + space / 2 - center)
    right = left
  }
  return offsets
}

export function SavingsChart({ timeline, onMonth, accountMonth }: {
  timeline: ReturnType<typeof savingsWindow>
  onMonth: Props['onMonth']
  accountMonth?: string
}) {
  const { rows, viewport, show } = timeline
  const { preview, handlers } = useSavingsGesture(viewport, rows.length, show)
  const plot = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(360)
  const account = accountMonth !== undefined
  const label = account ? '共同口座の残高' : '貯金額'
  const empty = !rows.length

  useLayoutEffect(() => {
    const element = plot.current
    if (!element) return
    const measure = () => { if (element.clientWidth) setWidth(element.clientWidth) }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [empty])

  if (empty) return <p className="chart-empty">表示できる{label}はありません。</p>
  const { start, size } = preview && preview.start + preview.size <= rows.length ? preview : viewport
  const offset = Math.floor(start)
  const visible = rows.slice(offset, Math.ceil(start + size))
  const high = Math.max(0, ...visible.map(row => row.balance))
  const low = Math.min(0, ...visible.map(row => row.balance))
  const scale = high - low || 1
  const baseline = -low / scale * 100
  const column = width / size
  // Keep every bar tappable, but skip labels that would overlap on small screens.
  const amounts = visible.map(row => amountInYen(row.balance))
  // Estimate tabular digits, narrower commas and the full-width yen suffix in em.
  const em = Math.max(...amounts.map(text => 1 + (text.length - 1) * 0.58 - (text.split(',').length - 1) * 0.29))
  const fontSize = column < em * 11 + 3 && column >= em * 10 + 3 ? 10 : 11
  const amountWidth = Math.ceil(em * fontSize + 3)
  const labels = labelOffsets(visible, width, column, start - offset, amountWidth, true)
  const ticks = labelOffsets(visible, width, column, start - offset, 31)
  const period = periodLabel(visible[0].month, visible.at(-1)!.month, width < 336)
  const page = (direction: number) => show({ start: start + size * direction, size })
  const zoom = (delta: number) => {
    const keepFirst = accountMonth === visible[0].month && size > 1
    show({ start: keepFirst ? start : start - delta, size: size + delta })
  }

  return (
    <div className="savings-panel">
      <h2 className="sr-only">月ごとの{label}</h2>
      <div className="savings-controls" role="group" aria-label="グラフの表示期間">
        <button type="button" className="zoom-step" aria-label="縮小して表示月数を増やす"
          disabled={size >= Math.min(MAX_MONTHS, rows.length)} onClick={() => zoom(1)}>−</button>
        <button type="button" aria-label="前の期間" disabled={start <= 0} onClick={() => page(-1)}><IconChevronLeft /></button>
        <button type="button" className="savings-period" aria-label="最新の期間に戻る" aria-describedby="savings-period-label"
          onClick={() => {
            const latest = rows.at(-1)!.month
            show({ start: rows.length - DEFAULT_MONTHS, size: DEFAULT_MONTHS }, account ? latest : undefined)
            if (account) onMonth(latest)
          }}>
          <span id="savings-period-label" aria-live="polite">{period}<small>{Math.round(size)}か月</small></span>
        </button>
        <button type="button" aria-label="次の期間" disabled={start + size >= rows.length} onClick={() => page(1)}><IconChevronRight /></button>
        <button type="button" className="zoom-step" aria-label="拡大して表示月数を減らす"
          disabled={size <= 1} onClick={() => zoom(-1)}>＋</button>
      </div>
      <div className="savings-plot" ref={plot} role="group" aria-label={label + 'の推移'} {...handlers}>
        {visible.map(({ month, balance }, index) => {
          const height = Math.abs(balance) / scale * 100
          const negative = balance < 0
          const bottom = negative ? baseline - height : baseline
          const selected = account ? month === accountMonth : undefined
          return (
            <button key={month} type="button" className={'saving-month' + (negative ? ' below' : '')}
              style={{ flexBasis: 100 / size + '%', transform: 'translateX(' + (offset - start) * 100 + '%)' }}
              aria-pressed={selected} onClick={() => {
                if (account) show(viewport, month)
                onMonth(month)
              }}
              aria-label={monthLabel(month) + 'の' + label + ' ' + amounts[index] + '、明細を表示'}>
              <span className="saving-scale">
                {index > 0 && month.endsWith('-01') && <span className="saving-year" />}
                <span className="saving-baseline" style={{ bottom: baseline + '%' }} />
                <span className="saving-bar" style={{ bottom: bottom + '%', height: height + '%' }} />
                {labels.has(index) && <span className="saving-value"
                  style={{ fontSize, left: labels.get(index), bottom: (negative ? bottom : bottom + height) + '%' }}>{amounts[index]}</span>}
              </span>
              <span className="saving-tick" style={{ left: ticks.get(index) }}>{ticks.has(index) ? monthShort(month) : ''}</span>
            </button>
          )
        })}
      </div>
      {!account && <p className="savings-caption">記録開始からの累計（収入 − 支出）</p>}
    </div>
  )
}

export function SavingsList({ rows, onMonth }: Props) {
  const multiYear = rows[0]?.month.slice(0, 4) !== rows.at(-1)?.month.slice(0, 4)
  return (
    <div className="savings-list">
      {[...rows].reverse().map(({ month, balance, change }) => (
        <button key={month} type="button" className="savings-row" onClick={() => onMonth(month)}>
          <span>{multiYear ? monthLabel(month) : monthShort(month)}</span>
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
