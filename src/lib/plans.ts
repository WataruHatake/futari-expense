import { addMonths, daysInMonth, monthKeyOf, pad } from './format'
import type { Plan, PlanFilterId } from './types'

export const CALENDAR_PLAN_LIMIT = 3

export function planEndDate(p: Pick<Plan, 'date' | 'endDate'>): string {
  return p.endDate || p.date
}

export function planMatchesFilter(p: Pick<Plan, 'who'>, filter: PlanFilterId): boolean {
  return filter === 'all' || p.who === filter
}

export function filterMonthPlans(
  plans: readonly Plan[],
  viewMonth: string,
  currentMonth: string,
  filter: PlanFilterId,
): Plan[] {
  const from = `${viewMonth}-01`
  return plans.filter(
    (p) =>
      planEndDate(p) >= from &&
      (viewMonth === currentMonth || monthKeyOf(p.date) <= viewMonth) &&
      planMatchesFilter(p, filter),
  )
}

export function plansOn(plans: readonly Plan[], dstr: string, filter: PlanFilterId): Plan[] {
  return plans.filter((p) => p.date <= dstr && planEndDate(p) >= dstr && planMatchesFilter(p, filter))
}

export interface CalendarCell {
  date: string
  day: number
  out: boolean
}

export function buildCalendarCells(viewMonth: string): CalendarCell[] {
  const [yStr, mStr] = viewMonth.split('-')
  const y = parseInt(yStr, 10)
  const m = parseInt(mStr, 10)
  const firstDow = new Date(y, m - 1, 1).getDay()
  const dim = daysInMonth(viewMonth)
  const prevKey = addMonths(viewMonth, -1)
  const prevDim = daysInMonth(prevKey)
  const nextKey = addMonths(viewMonth, 1)

  const cells: CalendarCell[] = []
  for (let i = 0; i < firstDow; i++) {
    const pd = prevDim - firstDow + 1 + i
    cells.push({ date: `${prevKey}-${pad(pd)}`, day: pd, out: true })
  }
  for (let i = 1; i <= dim; i++) {
    cells.push({ date: `${viewMonth}-${pad(i)}`, day: i, out: false })
  }
  const rest = (7 - (cells.length % 7)) % 7
  for (let i = 1; i <= rest; i++) {
    cells.push({ date: `${nextKey}-${pad(i)}`, day: i, out: true })
  }
  return cells
}

export interface CalendarRangeBar {
  plan: Plan
  start: number
  end: number
  lane: number
  time: string
  firstDay: string
  lastDay: string
  id: string
}

export interface CalendarLaneInfo {
  end: number
  timed: boolean
  timedBefore: number
}

export function calendarWeekRanges(
  days: readonly CalendarCell[],
  plans: readonly Plan[],
  row: number,
): { ranges: CalendarRangeBar[]; lanes: CalendarLaneInfo[] } {
  const lanes: CalendarLaneInfo[] = []
  const ranges: CalendarRangeBar[] = []
  // Plans are already ordered by start date. Reuse a row once its last bar has ended.
  for (const p of plans) {
    const endDate = planEndDate(p)
    if (endDate <= p.date) continue
    const start = days.findIndex((day) => day.date >= p.date)
    const next = days.findIndex((day) => day.date > endDate)
    const end = next === -1 ? days.length - 1 : next - 1
    let lane = lanes.findIndex((candidate) => candidate.end < start)
    if (lane === -1) {
      if (lanes.length === CALENDAR_PLAN_LIMIT) continue
      lane = lanes.length
      lanes.push({ end: -1, timed: false, timedBefore: 0 })
    }
    const firstDay = days[start].date
    const time = firstDay === p.date ? p.time || '' : ''
    lanes[lane].end = end
    if (time) lanes[lane].timed = true
    ranges.push({
      plan: p,
      start,
      end,
      lane,
      time,
      firstDay,
      lastDay: days[end].date,
      id: `cal-range-${row}-${ranges.length}`,
    })
  }
  let timedLanes = 0
  for (const lane of lanes) {
    lane.timedBefore = timedLanes
    if (lane.timed) timedLanes++
  }
  return { ranges, lanes }
}
