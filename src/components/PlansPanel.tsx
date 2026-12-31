import type { CSSProperties } from 'react'

import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { CalendarFooter, MonthCalendar, type SelectDay } from '@/components/MonthCalendar'
import { PLAN_WHO, whoById } from '@/lib/constants'
import { currentMonthKey, dateLabel, todayStr, yen } from '@/lib/format'
import { JP_HOLIDAYS } from '@/lib/holidays-jp'
import {
  type CalendarCell,
  CALENDAR_PLAN_LIMIT,
  calendarWeekRanges,
  filterMonthPlans,
  planEndDate,
  planMatchesFilter,
  plansOn,
} from '@/lib/plans'
import type { Plan, PlanFilterId, PlanViewMode } from '@/lib/types'

import { IconCalendar, IconChevronRight } from './Icons'

interface PlansPanelProps {
  viewMonth: string
  plans: readonly Plan[]
  planFilter: PlanFilterId
  planView: PlanViewMode
  calDay: string
  now?: Date
  onChangeFilter: (filter: PlanFilterId) => void
  onChangeView: (view: PlanViewMode) => void
  onSelectDay: SelectDay
  onMoveMonth: (step: number) => void
  onSelectPlan: (plan: Plan) => void
}

export function PlanRow({ plan, viewMonth, onSelect }: { plan: Plan; viewMonth: string; onSelect: (p: Plan) => void }) {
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

function planWeek(days: readonly CalendarCell[], row: number, filteredPlans: readonly Plan[]) {
  const firstDay = days[0].date
  const lastDay = days[days.length - 1].date
  const weekPlans = filteredPlans.filter((p) => p.date <= lastDay && planEndDate(p) >= firstDay)
  const layout = calendarWeekRanges(days, weekPlans, row)

  return {
    days: days.map((c, col) => {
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
      return {
        describedBy,
        style: cellStyle,
        content: (
          <>
            {singleDays.map((p) => (
              <span key={p.id}>
                <CalendarChip plan={p} time={p.time} />
              </span>
            ))}
            {hiddenCount > 0 && <span className="cal-more">+{hiddenCount}件</span>}
          </>
        ),
      }
    }),
    overlay: layout.ranges.map((range) => {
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
    }),
  }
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
  const dayPlans = plansOn(plans, calDay, planFilter)
  const dayHoliday = JP_HOLIDAYS[calDay]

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
            { value: 'calendar', label: 'カレンダー' },
            { value: 'list', label: 'タスク' },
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
          <h2 className="section-title">タスク一覧 <span>{listPlans.length}件</span></h2>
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
                表示できるタスクがありません。
                <br />
                右下の＋ボタンから追加できます。
              </p>
            </div>
          )}
        </>
      ) : (
        <div id="plan-cal">
          <MonthCalendar
            variant="plans"
            viewMonth={viewMonth}
            today={today}
            selected={calDay}
            onSelectDay={onSelectDay}
            onMoveMonth={onMoveMonth}
            renderWeek={(days, row) => planWeek(days, row, filteredPlans)}
          />

          <CalendarFooter viewMonth={viewMonth} onMoveMonth={onMoveMonth} />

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
