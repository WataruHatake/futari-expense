import { Fragment, useEffect, useRef, type CSSProperties } from 'react'

import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { SoftGlassPillGroup, SoftGlassPillItem } from '@/components/SoftGlass'
import { PLAN_WHO, whoById } from '@/lib/constants'
import { currentMonthKey, dateLabel, monthLabel, todayStr, yen } from '@/lib/format'
import { JP_HOLIDAYS } from '@/lib/holidays-jp'
import {
  buildCalendarCells,
  CALENDAR_PLAN_LIMIT,
  calendarWeekRanges,
  filterMonthPlans,
  planEndDate,
  planMatchesFilter,
  plansOn,
} from '@/lib/plans'
import type { Plan, PlanFilterId, PlanViewMode } from '@/lib/types'

import { IconCalendar, IconChevronLeft, IconChevronRight } from './Icons'

interface PlansPanelProps {
  viewMonth: string
  plans: readonly Plan[]
  planFilter: PlanFilterId
  planView: PlanViewMode
  calDay: string
  now?: Date
  onChangeFilter: (filter: PlanFilterId) => void
  onChangeView: (view: PlanViewMode) => void
  onSelectDay: (date: string) => void
  onMoveMonth: (step: number) => void
  onSelectPlan: (plan: Plan) => void
}

function PlanRow({ plan, viewMonth, onSelect }: { plan: Plan; viewMonth: string; onSelect: (p: Plan) => void }) {
  const who = whoById(plan.who)
  const end = planEndDate(plan)
  const info: string[] = []
  if (end !== plan.date) {
    const startYear = plan.date.slice(0, 4)
    const endYear = end.slice(0, 4)
    const showYears = startYear !== endYear || startYear !== viewMonth.slice(0, 4)
    const startLabel = (showYears ? `${startYear}年` : '') + dateLabel(plan.date)
    const endLabel = (showYears ? `${endYear}年` : '') + dateLabel(end)
    info.push(`${startLabel}〜${endLabel}${plan.time ? ` ・ 初日 ${plan.time}` : ''}`)
  } else if (plan.time) {
    info.push(plan.time)
  }
  if (Number.isSafeInteger(plan.plannedBudget) && (plan.plannedBudget as number) >= 0) {
    info.push(`仮予算 ${yen(plan.plannedBudget as number)}${end !== plan.date ? '（期間合計）' : ''}`)
  }
  if (plan.memo) info.push(plan.memo)

  return (
    <button type="button" className="row" data-plan={plan.id} onClick={() => onSelect(plan)}>
      <span className="tag" data-person={who.id}>
        <span className="dot" style={{ background: who.color }} />
        {who.name}
      </span>
      <span className="row-main">
        <span className="row-title">{plan.title}</span>
        {info.map((line, i) => (
          <span key={i} className="row-sub">
            {line}
          </span>
        ))}
      </span>
      <IconChevronRight />
    </button>
  )
}

function CalendarChip({ plan, time }: { plan: Plan; time?: string }) {
  const who = whoById(plan.who)
  return (
    <>
      <span
        className="cal-chip"
        data-person={who.id}
        title={`${who.name}・${plan.title}`}
        style={{ background: who.color, color: `var(--person-${who.id}-ink)` }}
      >
        <span className="cal-chip-title">
          <span className="cal-chip-title-text">{plan.title}</span>
        </span>
      </span>
      {time ? <span className="cal-chip-time">{time}</span> : null}
    </>
  )
}

export function PlansPanel({
  viewMonth,
  plans,
  planFilter,
  planView,
  calDay,
  now,
  onChangeFilter,
  onChangeView,
  onSelectDay,
  onMoveMonth,
  onSelectPlan,
}: PlansPanelProps) {
  const effectiveNow = now ?? new Date()
  const cur = currentMonthKey(effectiveNow)
  const today = todayStr(effectiveNow)
  const from = `${viewMonth}-01`
  const listPlans = filterMonthPlans(plans, viewMonth, cur, planFilter)
  const filteredPlans = plans.filter((p) => planMatchesFilter(p, planFilter))
  const cells = buildCalendarCells(viewMonth)
  const dayPlans = plansOn(plans, calDay, planFilter)
  const dayHoliday = JP_HOLIDAYS[calDay]

  const gridRef = useRef<HTMLDivElement>(null)
  const monthBarRef = useRef<HTMLDivElement>(null)
  const prevMonthRef = useRef<string>(viewMonth)
  const motionRef = useRef<Animation | null>(null)
  const moveMonthRef = useRef(onMoveMonth)
  moveMonthRef.current = onMoveMonth

  // Animate calendar grid when month changes in calendar view.
  useEffect(() => {
    const grid = gridRef.current
    const prev = prevMonthRef.current
    prevMonthRef.current = viewMonth
    if (!grid || !prev || prev === viewMonth || planView !== 'calendar') return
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
  }, [viewMonth, planView])

  // Diagonal horizontal touch flicks switch calendar months while preserving vertical scroll & taps.
  useEffect(() => {
    const grid = gridRef.current
    if (!grid || planView !== 'calendar') return
    let start: { id: number; x: number; y: number; time: number; rejected: boolean } | null = null
    let suppressClick = false
    const motion = window.matchMedia?.('(prefers-reduced-motion: no-preference)')

    // Preview the direction without changing the month or stealing vertical scroll.
    const resetDrag = (settle = true) => {
      const transform = grid.style.transform
      grid.style.transform = ''
      if (settle && transform && motion?.matches && grid.animate) {
        motionRef.current = grid.animate(
          [{ transform }, { transform: 'translateX(0)' }],
          { duration: 180, easing: 'cubic-bezier(.2,.85,.35,1)' },
        )
      }
    }

    function displacement(event: PointerEvent) {
      const x = event.clientX - start!.x
      const y = event.clientY - start!.y
      const horizontal = Math.abs(x)
      const vertical = Math.abs(y)
      if (horizontal > 12 || vertical > 12) suppressClick = true
      if (vertical >= 18 && vertical > horizontal * 1.25) start!.rejected = true
      return { x, horizontal, vertical }
    }

    const onDocPointerDown = (event: PointerEvent) => {
      if (!start || event.pointerType !== 'touch' || event.isPrimary) return
      start = null
      resetDrag()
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
      if (!start || event.pointerId !== start.id) return
      const { x, horizontal, vertical } = displacement(event)
      if (start.rejected || !motion?.matches) {
        resetDrag()
        return
      }
      if (!grid.style.transform && (horizontal <= 12 || horizontal < vertical * 1.25)) return
      motionRef.current?.cancel()
      const distance = Math.sign(x) * Math.max(0, horizontal - 12)
      const offset = distance / (1 + Math.abs(distance) / 56)
      grid.style.transform = `translateX(${offset}px)`
    }
    const onPointerCancel = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return
      start = null
      resetDrag()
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
      resetDrag(!advance)
      if (advance) moveMonthRef.current(movement.x < 0 ? 1 : -1)
    }
    const onClickCapture = (event: MouseEvent) => {
      if (!suppressClick || event.detail === 0) return
      suppressClick = false
      event.preventDefault()
      event.stopPropagation()
    }

    document.addEventListener('pointerdown', onDocPointerDown, true)
    grid.addEventListener('pointerdown', onPointerDown)
    grid.addEventListener('pointermove', onPointerMove)
    grid.addEventListener('pointercancel', onPointerCancel)
    grid.addEventListener('pointerup', onPointerUp)
    grid.addEventListener('click', onClickCapture, true)

    return () => {
      motionRef.current?.cancel()
      resetDrag(false)
      document.removeEventListener('pointerdown', onDocPointerDown, true)
      grid.removeEventListener('pointerdown', onPointerDown)
      grid.removeEventListener('pointermove', onPointerMove)
      grid.removeEventListener('pointercancel', onPointerCancel)
      grid.removeEventListener('pointerup', onPointerUp)
      grid.removeEventListener('click', onClickCapture, true)
    }
  }, [planView])

  const weeks: (typeof cells)[] = []
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7))
  }

  const listGroups: { date: string; items: Plan[] }[] = []
  for (const p of listPlans) {
    const visibleDate = p.date < from ? from : p.date
    const last = listGroups[listGroups.length - 1]
    if (!last || last.date !== visibleDate) {
      listGroups.push({ date: visibleDate, items: [p] })
    } else {
      last.items.push(p)
    }
  }

  const stepFromCalendarFooter = (delta: number) => {
    onMoveMonth(delta)
    monthBarRef.current?.scrollIntoView?.({ block: 'nearest' })
  }

  return (
    <section id="panel-plans" className="panel">
      <div className="mb-3">
        <GlassTabs
          aria-label="予定の表示方法"
          size="md"
          value={planView}
          onValueChange={onChangeView}
          className="glass-tabs-full"
          options={[
            { value: 'list', label: 'リスト' },
            { value: 'calendar', label: 'カレンダー' },
          ]}
        />
      </div>

      <div className="chips" id="plan-filters">
        <button
          type="button"
          className={`chip${planFilter === 'all' ? ' active' : ''}`}
          aria-pressed={planFilter === 'all'}
          data-filter="all"
          onClick={() => onChangeFilter('all')}
        >
          すべて
        </button>
        {PLAN_WHO.map((who) => (
          <button
            key={who.id}
            type="button"
            className={`chip${planFilter === who.id ? ' active' : ''}`}
            aria-pressed={planFilter === who.id}
            data-filter={who.id}
            onClick={() => onChangeFilter(who.id)}
          >
            <span className="dot" style={{ background: who.color }} />
            {who.name}
          </button>
        ))}
      </div>

      {planView === 'list' ? (
        <>
          <h2 className="section-title">予定一覧 <span>{listPlans.length}件</span></h2>
          <div id="plan-list">
            {listGroups.map((group) => (
              <div key={group.date} className="day-section">
                <div className="day-head">
                  <span>{dateLabel(group.date)}</span>
                </div>
                <div className="group-card">
                  {group.items.map((p) => (
                    <PlanRow key={p.id} plan={p} viewMonth={viewMonth} onSelect={onSelectPlan} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          {listPlans.length === 0 && (
            <div className="empty" id="plan-empty">
              <IconCalendar strokeWidth={1.6} />
              <p>
                表示できる予定がありません。
                <br />
                右下の＋ボタンから追加できます。
              </p>
            </div>
          )}
        </>
      ) : (
        <div id="plan-cal">
          <div className="cal-frame">
            <div className="cal-head" aria-hidden="true">
              <span className="sun">日</span>
              <span>月</span>
              <span>火</span>
              <span>水</span>
              <span>木</span>
              <span>金</span>
              <span className="sat">土</span>
            </div>
            <div id="cal-grid" ref={gridRef} data-month={viewMonth}>
              {weeks.map((days, weekIdx) => {
                const row = weekIdx + 1
                const firstDay = days[0].date
                const lastDay = days[days.length - 1].date
                const weekPlans = filteredPlans.filter((p) => p.date <= lastDay && planEndDate(p) >= firstDay)
                const layout = calendarWeekRanges(days, weekPlans, row)

                return (
                  <Fragment key={firstDay}>
                    {days.map((c, col) => {
                      const holiday = JP_HOLIDAYS[c.date]
                      const label = dateLabel(c.date) + (holiday ? `・${holiday}` : '')
                      const dayRanges = layout.ranges.filter((r) => r.start <= col && col <= r.end)
                      const describedBy = dayRanges.length ? dayRanges.map((r) => r.id).join(' ') : undefined
                      const lastLane = dayRanges.reduce((acc, r) => Math.max(acc, r.lane), -1)
                      const lane = lastLane >= 0 ? layout.lanes[lastLane] : null
                      const cellStyle = lane
                        ? ({
                            '--cal-day-lanes': lastLane + 1,
                            '--cal-day-timed-lanes': lane.timedBefore + Number(lane.timed),
                          } as CSSProperties)
                        : undefined
                      const dayAllPlans = weekPlans.filter((p) => p.date <= c.date && planEndDate(p) >= c.date)
                      const singleDays = dayAllPlans
                        .filter((p) => planEndDate(p) === p.date)
                        .slice(0, CALENDAR_PLAN_LIMIT - dayRanges.length)
                      const hiddenCount = dayAllPlans.length - dayRanges.length - singleDays.length
                      const dowCls = col === 0 ? ' sun' : col === 6 ? ' sat' : ''

                      return (
                        <button
                          key={c.date}
                          type="button"
                          className={`cal-cell${dowCls}${holiday ? ' holiday' : ''}${c.out ? ' out' : ''}${c.date === calDay ? ' sel' : ''}`}
                          data-day={c.date}
                          aria-label={label}
                          aria-pressed={c.date === calDay}
                          aria-current={c.date === today ? 'date' : undefined}
                          aria-describedby={describedBy}
                          style={cellStyle}
                          onClick={() => onSelectDay(c.date)}
                        >
                          <span className={`cal-num${c.date === today ? ' today' : ''}`}>{c.day}</span>
                          <span className="cal-chips">
                            {holiday && (
                              <span className="cal-holiday" title={holiday}>
                                <span className="cal-chip-title">
                                  <span className="cal-chip-title-text">{holiday}</span>
                                </span>
                              </span>
                            )}
                            {singleDays.map((p) => (
                              <span key={p.id}>
                                <CalendarChip plan={p} time={p.time} />
                              </span>
                            ))}
                            {hiddenCount > 0 && <span className="cal-more">+{hiddenCount}件</span>}
                          </span>
                        </button>
                      )
                    })}

                    {layout.ranges.map((range) => {
                      const plan = range.plan
                      const starts = range.firstDay === plan.date ? ' cal-range-start' : ''
                      const ends = range.lastDay === planEndDate(plan) ? ' cal-range-end' : ''
                      const rangeStyle = {
                        gridRow: `${row} / ${row + 1}`,
                        gridColumn: `${range.start + 1} / ${range.end + 2}`,
                        '--cal-range-lane': range.lane,
                        '--cal-range-timed-before': layout.lanes[range.lane].timedBefore,
                      } as CSSProperties
                      return (
                        <span
                          key={range.id}
                          className={`cal-range${starts}${ends}`}
                          id={range.id}
                          aria-hidden="true"
                          data-range-plan={plan.id}
                          data-range-start={range.firstDay}
                          data-range-end={range.lastDay}
                          style={rangeStyle}
                        >
                          <CalendarChip plan={plan} time={range.time} />
                        </span>
                      )
                    })}
                  </Fragment>
                )
              })}
            </div>
          </div>

          <div
            className="monthbar cal-monthbar"
            id="cal-monthbar"
            ref={monthBarRef}
            role="group"
            aria-label="カレンダーの月移動"
          >
            <SoftGlassPillGroup aria-label="カレンダー月切替">
              <SoftGlassPillItem
                id="cal-prev-month"
                aria-label="前の月"
                aria-controls="cal-grid"
                onClick={() => stepFromCalendarFooter(-1)}
              >
                <IconChevronLeft />
              </SoftGlassPillItem>
              <SoftGlassPillItem
                id="cal-next-month"
                aria-label="次の月"
                aria-controls="cal-grid"
                onClick={() => stepFromCalendarFooter(1)}
              >
                <IconChevronRight />
              </SoftGlassPillItem>
            </SoftGlassPillGroup>
            <span className="monthlabel" id="cal-month-label" aria-live="polite">
              {monthLabel(viewMonth)}
            </span>
          </div>

          <div id="cal-detail" className="day-section mt-3">
            <div className="day-head">
              <span>{dateLabel(calDay)}</span>
              {dayHoliday && <span className="cal-day-holiday">{dayHoliday}</span>}
            </div>
            {dayPlans.length === 0 ? (
              <p className="cal-none">この日の予定はありません。</p>
            ) : (
              <div className="group-card">
                {dayPlans.map((p) => (
                  <PlanRow key={p.id} plan={p} viewMonth={viewMonth} onSelect={onSelectPlan} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
