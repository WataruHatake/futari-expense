import { monthLabel, yen } from '@/lib/format'
import { cashflow, entriesByDate, signedYen, type LedgerItem } from '@/lib/ledger'
import { IconReceipt, IconSearch } from './Icons'
import { CashflowSummary } from './LedgerScope'
import { MonthCalendar, type SelectDay } from './MonthCalendar'
import { MonthNavigation } from './MonthNavigation'

export interface CalendarDisplay {
  net: boolean
  expanded: boolean
  pinned: boolean
}

export const defaultCalendarDisplay: CalendarDisplay = { net: false, expanded: false, pinned: true }

export function CalendarTools({ display, onChange }: {
  display: CalendarDisplay
  onChange: (display: CalendarDisplay) => void
}) {
  const { net, expanded, pinned } = display
  const fixed = pinned && !expanded
  return (
    <div className="calendar-tools" role="group" aria-label="カレンダーの表示設定">
      <div className="calendar-key">
        <button type="button" aria-pressed={net} onClick={() => onChange({ ...display, net: !net })}>日別収支</button>
      </div>
      <button type="button" className="calendar-pin" aria-pressed={fixed} aria-label="カレンダーと月合計を固定"
        title={fixed ? '固定を解除' : 'カレンダーと月合計を固定'}
        onClick={() => onChange({ ...display, expanded: false, pinned: !fixed })}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 3h6m-5 0-1 7-3 3v2h12v-2l-3-3-1-7Z" fill={fixed ? 'currentColor' : 'none'} />
          <path d="M12 15v6" />
        </svg>
      </button>
      <button type="button" className="calendar-zoom" aria-controls="cal-grid"
        aria-label={expanded ? 'カレンダーを縮小' : 'カレンダーを拡大'} title={expanded ? '縮小' : '拡大'}
        onClick={() => onChange({ ...display, expanded: !expanded })}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d={expanded ? 'M9 3v6H3m18 6h-6v6M4 4l5 5m6 6 5 5' : 'M3 9V3h6m6 18h6v-6M3 3l6 6m6 6 6 6'} />
        </svg>
      </button>
    </div>
  )
}

interface Props {
  month: string
  selected: string
  today: string
  entries: readonly LedgerItem[]
  display: CalendarDisplay
  onSelect: SelectDay
  onMoveMonth: (step: number) => void
  onToday: () => void
  onList: () => void
  onSearch: () => void
}

// Keep every digit. Allow for separators and the sign when the grid has little room.
function DayAmount({ value, net = false }: { value: number; net?: boolean }) {
  const amount = Math.abs(value).toLocaleString('ja-JP')
  const sign = net ? (value > 0 ? '+' : value < 0 ? '−' : '') : ''
  const length = amount.length + sign.length
  const size = length >= 10 ? ' extra-long' : length >= 8 ? ' long' : length === 7 ? ' wide' : ''
  return (
    <span className={'day-amount' + size + (value > 0 ? ' day-earned' : value < 0 ? ' day-spent' : '')}>
      {sign}{amount}<span className="day-currency">円</span>
    </span>
  )
}

export function LedgerCalendar({
  month, selected, today, entries, display, onSelect, onMoveMonth, onToday, onList, onSearch,
}: Props) {
  const days = entriesByDate(entries)
  const { net, expanded } = display
  return (
    <section aria-label={monthLabel(month) + 'の収支カレンダー'}
      className={'ledger-calendar' + (expanded ? ' expanded' : '')}>
      <header className="ledger-monthbar">
        <div className="ledger-view">
          <button type="button" onClick={onList}><IconReceipt />一覧</button>
        </div>
        <MonthNavigation month={month} onMove={onMoveMonth} onToday={onToday} />
        <button type="button" className="round-action" aria-label="収支を検索" onClick={onSearch}><IconSearch /></button>
      </header>
      <MonthCalendar variant="ledger" viewMonth={month} today={today} selected={selected}
        scrollsOnSelect={!display.pinned || expanded}
        onSelectDay={(date, action) => onSelect(date === selected && action !== 'open' ? '' : date, action)}
        onMoveMonth={onMoveMonth} renderWeek={week => ({
          days: week.map(({ date, out }) => {
            if (out) return { summary: 'この月に移動' }
            const items = days.get(date)
            if (!items) return {
              summary: '記録なし',
              content: date < today && entries.length > 0 ? <span className="zero-day">0円</span> : null,
            }
            const { spending, income, balance } = cashflow(items)
            return {
              summary: '収入 ' + yen(income) + ' 支出 ' + yen(spending) + ' 収支 ' + signedYen(balance),
              content: <span className="day-amounts">
                {net ? <DayAmount value={balance} net /> : (
                  <>
                    {income > 0 && <DayAmount value={income} />}
                    {spending > 0 && <DayAmount value={-spending} />}
                  </>
                )}
              </span>,
            }
          }),
        })} />
      <CashflowSummary entries={entries} label="カレンダーの月間収支" statement />
    </section>
  )
}
