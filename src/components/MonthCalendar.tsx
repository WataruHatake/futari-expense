import { Fragment, useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from 'react'

import { WEEKDAYS } from '@/lib/constants'
import { dateLabel } from '@/lib/format'
import { JP_HOLIDAYS } from '@/lib/holidays-jp'
import { buildCalendarCells, type CalendarCell } from '@/lib/plans'
import { MonthNavigation } from './MonthNavigation'

interface CalendarWeek {
  days: {
    content?: ReactNode
    summary?: string
    describedBy?: string
    style?: CSSProperties
  }[]
  overlay?: ReactNode
}

const DOUBLE_TAP_MS = 400
export type SelectDay = (date: string, action?: 'select' | 'open') => void

interface Props {
  variant: 'plans' | 'ledger'
  viewMonth: string
  selected: string
  today: string
  onSelectDay: SelectDay
  scrollsOnSelect?: boolean
  onMoveMonth: (step: number) => void
  renderWeek: (days: readonly CalendarCell[], row: number) => CalendarWeek
}

// Each tab supplies its own day contents. Date buttons, holidays, swipe behavior and navigation stay in sync.
export function MonthCalendar({ variant, viewMonth, selected, today, onSelectDay, scrollsOnSelect, onMoveMonth, renderWeek }: Props) {
  const gridRef = useRef<HTMLDivElement>(null)
  const prevMonthRef = useRef<string>(viewMonth)
  const motionRef = useRef<Animation | null>(null)
  const moveMonthRef = useRef(onMoveMonth)
  moveMonthRef.current = onMoveMonth
  const pendingTap = useRef<{ date: string; timer: number; select?: () => void } | null>(null)
  const cancelTap = useCallback(() => {
    if (pendingTap.current) window.clearTimeout(pendingTap.current.timer)
    pendingTap.current = null
  }, [])
  const finishTap = useCallback(() => {
    const select = pendingTap.current?.select
    cancelTap()
    select?.()
  }, [cancelTap])

  // Touch can produce two clicks with detail=1, or just one with detail=2
  // in WKWebView. Use the actual cell when both clicks are available.
  function tapDay(date: string, out: boolean, detail: number) {
    const repeated = pendingTap.current ? pendingTap.current.date === date : detail === 2
    cancelTap()
    if (detail === 0) return onSelectDay(date) // Keyboard / assistive activation
    if (repeated) return onSelectDay(date, 'open')

    // Keep the cell under the finger if selecting it would move the calendar.
    const select = out || scrollsOnSelect ? () => onSelectDay(date) : undefined
    pendingTap.current = { date, timer: window.setTimeout(finishTap, DOUBLE_TAP_MS), select }
    if (!select) onSelectDay(date)
  }

  useEffect(() => cancelTap, [cancelTap, viewMonth, scrollsOnSelect])

  // Animate calendar grid when month changes in calendar view.
  useEffect(() => {
    const grid = gridRef.current
    const prev = prevMonthRef.current
    prevMonthRef.current = viewMonth
    if (!grid || !prev || prev === viewMonth) return
    if (motionRef.current) motionRef.current.cancel()
    if (
      typeof grid.animate === 'function' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: no-preference)').matches
    ) {
      motionRef.current = grid.animate(
        [
          { transform: `translateX(${viewMonth > prev ? 32 : -32}px)`, opacity: 0.8 },
          { transform: 'translateX(0)', opacity: 1 },
        ],
        { duration: 180, easing: 'ease-out' },
      )
    }
  }, [viewMonth])

  // Diagonal horizontal touch flicks switch calendar months while preserving vertical scroll & taps.
  useEffect(() => {
    const grid = gridRef.current
    if (!grid) return
    let start: { id: number; x: number; y: number; time: number; rejected: boolean } | null = null
    let suppressClick = false

    function displacement(event: PointerEvent) {
      const x = event.clientX - start!.x
      const y = event.clientY - start!.y
      const horizontal = Math.abs(x)
      const vertical = Math.abs(y)
      if (horizontal > 12 || vertical > 12) {
        suppressClick = true
        cancelTap()
      }
      if (vertical >= 18 && vertical > horizontal * 1.25) start!.rejected = true
      return { x, horizontal, vertical }
    }

    const onDocPointerDown = (event: PointerEvent) => {
      // A rapid tap on + still needs the date from the previous single tap.
      if (!event.isPrimary) cancelTap()
      else if (!grid.contains(event.target as Node)) finishTap()
      if (!start || event.pointerType !== 'touch' || event.isPrimary) return
      start = null
      suppressClick = true
    }
    const onPointerDown = (event: PointerEvent) => {
      start = null
      suppressClick = false
      if (event.pointerType !== 'touch') return
      if (!event.isPrimary) {
        suppressClick = true
        return
      }
      start = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        time: event.timeStamp,
        rejected: event.clientX < 20 || event.clientX > window.innerWidth - 20,
      }
    }
    const onPointerMove = (event: PointerEvent) => {
      if (start && event.pointerId === start.id) displacement(event)
    }
    const onPointerCancel = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return
      cancelTap()
      start = null
      suppressClick = true
    }
    const onPointerUp = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return
      const movement = displacement(event)
      const advance =
        !start.rejected &&
        event.timeStamp - start.time <= 650 &&
        movement.horizontal >= 64 &&
        movement.horizontal >= movement.vertical * 1.25
      start = null
      if (advance) moveMonthRef.current(movement.x < 0 ? 1 : -1)
    }
    const onClickCapture = (event: MouseEvent) => {
      if (!suppressClick || event.detail === 0) return
      suppressClick = false
      event.preventDefault()
      event.stopPropagation()
    }

    document.addEventListener('pointerdown', onDocPointerDown, true)
    document.addEventListener('keydown', finishTap, true)
    grid.addEventListener('pointerdown', onPointerDown)
    grid.addEventListener('pointermove', onPointerMove)
    grid.addEventListener('pointercancel', onPointerCancel)
    grid.addEventListener('pointerup', onPointerUp)
    grid.addEventListener('click', onClickCapture, true)

    return () => {
      document.removeEventListener('pointerdown', onDocPointerDown, true)
      document.removeEventListener('keydown', finishTap, true)
      grid.removeEventListener('pointerdown', onPointerDown)
      grid.removeEventListener('pointermove', onPointerMove)
      grid.removeEventListener('pointercancel', onPointerCancel)
      grid.removeEventListener('pointerup', onPointerUp)
      grid.removeEventListener('click', onClickCapture, true)
    }
  }, [cancelTap, finishTap])

  const cells = buildCalendarCells(viewMonth)
  const weeks: CalendarCell[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))

  return (
    <div className="cal-frame">
      <div className="cal-head" aria-hidden="true">
        {WEEKDAYS.map((name, col) => (
          <span key={name} className={col === 0 ? 'sun' : col === 6 ? 'sat' : undefined}>{name}</span>
        ))}
      </div>
      <div id="cal-grid" ref={gridRef} data-month={viewMonth}>
        {weeks.map((days, weekIndex) => {
          const week = renderWeek(days, weekIndex + 1)
          return (
            <Fragment key={days[0].date}>
              {days.map(({ date, day, out }, col) => {
                const holiday = JP_HOLIDAYS[date]
                const { summary, content, describedBy, style } = week.days[col]
                const weekday = col === 0 ? ' sun' : col === 6 ? ' sat' : ''
                const label = dateLabel(date) + (holiday ? '・' + holiday : '') + (summary ? ' ' + summary : '')
                return (
                  <button
                    key={date}
                    type="button"
                    className={`cal-cell${weekday}${holiday ? ' holiday' : ''}${out ? ' out' : ''}${date === selected ? ' sel' : ''}`}
                    data-day={date}
                    data-ledger-day={variant === 'ledger' ? date : undefined}
                    aria-label={label}
                    aria-pressed={date === selected}
                    aria-current={date === today ? 'date' : undefined}
                    aria-describedby={describedBy}
                    style={style}
                    onClick={event => tapDay(date, out, event.detail)}
                  >
                    <span className={`cal-num${date === today ? ' today' : ''}`}>{day}</span>
                    <span className="cal-chips">
                      {holiday && (
                        <span className="cal-holiday" title={holiday}>
                          <span className="cal-chip-title"><span className="cal-chip-title-text">{holiday}</span></span>
                        </span>
                      )}
                      {content}
                    </span>
                  </button>
                )
              })}
              {week.overlay}
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

export function CalendarFooter({ viewMonth, onMoveMonth }: Pick<Props, 'viewMonth' | 'onMoveMonth'>) {
  const monthBarRef = useRef<HTMLDivElement>(null)
  const stepFromCalendarFooter = (delta: number) => {
    onMoveMonth(delta)
    monthBarRef.current?.scrollIntoView?.({ block: 'nearest' })
  }
  return (
    <div className="cal-monthbar" id="cal-monthbar" ref={monthBarRef}>
      <MonthNavigation month={viewMonth} onMove={stepFromCalendarFooter} footer />
    </div>
  )
}
