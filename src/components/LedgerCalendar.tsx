import { useRef, useState } from 'react'
import { WEEKDAYS } from '@/lib/constants'
import { dateLabel, monthLabel, yen } from '@/lib/format'
import { JP_HOLIDAYS } from '@/lib/holidays-jp'
import { cashflow, entriesByDate, signedYen, type LedgerItem } from '@/lib/ledger'
import { buildCalendarCells } from '@/lib/plans'
import { CashflowSummary } from './LedgerScope'

interface Props {
  month: string
  selected: string
  today: string
  entries: readonly LedgerItem[]
  onSelect: (day: string) => void
}

// Full values are always available in the day detail and in the accessible label.
function compactAmount(value: number) {
  if (value < 10000) return String(value)
  if (value >= 1_000_000_000_000) return Math.round(value / 1_000_000_000_000) + '兆'
  if (value >= 100_000_000) return Math.round(value / 100_000_000) + '億'
  return (Math.round(value / 1000) / 10).toLocaleString('ja-JP', { useGrouping: false }) + '万'
}

export function LedgerCalendar({ month, selected, today, entries, onSelect }: Props) {
  const days = entriesByDate(entries)
  const current = days.get(selected) ?? []
  const [net, setNet] = useState(false)
  const details = useRef<HTMLDivElement>(null)
  return (
    <section aria-label={monthLabel(month) + 'の収支カレンダー'} className="ledger-calendar">
      <div className="money-grid">
        {WEEKDAYS.map(day => <span key={day} className="money-weekday">{day}</span>)}
        {buildCalendarCells(month).map(cell => {
          const { date, day, out } = cell
          if (out) return <span key={date} className="money-outside" aria-hidden="true" />
          const items = days.get(date) ?? []
          const { spending, balance, income } = cashflow(items)
          const holiday = JP_HOLIDAYS[date]
          const summary = items.length ? ' 収入 ' + yen(income) + ' 支出 ' + yen(spending) + ' 収支 ' + signedYen(balance) : ' 記録なし'
          return (
            <button type="button" key={date} data-ledger-day={date} aria-pressed={date === selected}
              aria-current={date === today ? 'date' : undefined} className={holiday ? 'holiday' : undefined}
              aria-label={dateLabel(date) + (holiday ?? '') + summary}
              onClick={() => {
                onSelect(date)
                requestAnimationFrame(() => details.current?.scrollIntoView({ block: 'nearest' }))
              }}>
              <span className="money-day">{day}</span>
              {net ? (
                <span className={balance > 0 ? 'day-earned' : 'day-spent'}>
                  {items.length > 0 && (balance < 0 ? '−' : balance > 0 ? '+' : '') + compactAmount(Math.abs(balance))}
                </span>
              ) : (
                <>
                  <span className="day-spent">{spending > 0 && compactAmount(spending)}</span>
                  <span className="day-earned">{income > 0 && '+' + compactAmount(income)}</span>
                </>
              )}
            </button>
          )
        })}
      </div>
      <div className="calendar-key" role="group" aria-label="日ごとの表示">
        <button type="button" aria-pressed={!net} onClick={() => setNet(false)}>支出と収入</button>
        <button type="button" aria-pressed={net} onClick={() => setNet(true)}>日別収支</button>
        <span>単位は円</span>
      </div>
      <div className="selected-summary" ref={details} aria-live="polite">
        <h3>{dateLabel(selected)} {JP_HOLIDAYS[selected]}</h3>
        <CashflowSummary entries={current} label="選択日の収支" />
      </div>
    </section>
  )
}
