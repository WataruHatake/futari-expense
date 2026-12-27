import { addMonths, daysInMonth, monthKeyOf, pad } from './format'
import type { ExpenseWriteInput, PersonalInput } from './types'

export const intervals = { monthly: '毎月', monthEnd: '毎月末', weekly: '毎週', yearly: '毎年' } as const
export type Frequency = keyof typeof intervals
type Template = PersonalInput | ExpenseWriteInput

export interface Schedule {
  frequency: Frequency
  endDate: string | null
  /** Keep the original day when changing the amount on a shorter month's payment. */
  anchorDay?: number
}

export interface RecurringRule<T extends Template = Template> extends Schedule {
  entry: T
  ts: number
  revision: number
  /** The key stays on the original due date even if the person moves this one payment. */
  exceptions?: Record<string, T | null>
}

export type RecurringRules<T extends Template = Template> = Record<string, RecurringRule<T>>
export interface Occurrence { ruleId: string; due: string; revision: number }
export interface Upcoming { id: string; rule: RecurringRule; next: string }

type NewRule<T extends Template> = { id: string; rule: RecurringRule<T> }
export type RecurringChange<T extends Template> =
  | ({ type: 'start' } & NewRule<T>)
  | { type: 'future'; id: string; revision: number; through: string; replacement: NewRule<T> | null }
  | { type: 'once'; occurrence: Occurrence; entry: T | null }

export function validDate(value: string) {
  return /^[1-9]\d{3}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value) &&
    Number(value.slice(-2)) <= daysInMonth(monthKeyOf(value))
}

// Work in calendar dates. UTC day arithmetic avoids DST shifting a weekly payment.
function dateAt(start: string, schedule: Schedule, index: number): string {
  if (schedule.frequency === 'weekly') {
    const d = new Date(start + 'T00:00:00Z')
    d.setUTCDate(d.getUTCDate() + 7 * index)
    return d.getUTCFullYear() > 9999 ? '' : d.toISOString().slice(0, 10)
  }
  const month = addMonths(monthKeyOf(start), index * (schedule.frequency === 'yearly' ? 12 : 1))
  if (month.length !== 7) return ''
  const last = daysInMonth(month)
  const day = schedule.frequency === 'monthEnd' ? last : Math.min(schedule.anchorDay ?? Number(start.slice(-2)), last)
  return month + '-' + pad(day)
}

export function scheduleError(start: string, schedule: Schedule) {
  if (!validDate(start) || !Object.hasOwn(intervals, schedule.frequency)) return '開始日と繰り返しを確認してください。'
  const { anchorDay, endDate } = schedule
  if (anchorDay != null && (!Number.isInteger(anchorDay) || anchorDay < 1 || anchorDay > 31 ||
    dateAt(start, schedule, 0) !== start)) return '繰り返す日付を確認してください。'
  if (endDate !== null && (!validDate(endDate) || endDate < dateAt(start, schedule, 0))) {
    return '終了日は初回の記録日以降にしてください。'
  }
  return ''
}

export function firstDue(start: string, schedule?: Schedule) {
  return schedule ? dateAt(start, schedule, 0) : start
}

function* dates(start: string, schedule: Schedule) {
  if (scheduleError(start, schedule)) return
  for (let i = 0; ; i++) {
    const due = dateAt(start, schedule, i)
    if (!due || (schedule.endDate && due > schedule.endDate)) return
    yield due
  }
}

export function previewDates(start: string, schedule: Schedule, today: string) {
  const first: string[] = []
  let dueCount = 0
  for (const due of dates(start, schedule)) {
    if (first.length < 3) first.push(due)
    if (due <= today) dueCount++
    else if (first.length === 3) break
  }
  return { first, dueCount }
}

function usable(rule: RecurringRule) {
  const entry = rule?.entry
  return entry && typeof entry.title === 'string' && typeof entry.memo === 'string' &&
    typeof entry.category === 'string' && Number.isSafeInteger(entry.amount) && entry.amount > 0 &&
    (entry.kind === 'income' || entry.kind === 'expense') && Number.isSafeInteger(rule.revision)
}

export function upcoming(rules: RecurringRules | undefined, today: string): Upcoming[] {
  const result: Upcoming[] = []
  for (const [id, rule] of Object.entries(rules ?? {})) {
    if (!usable(rule) || (rule.endDate && rule.endDate <= today)) continue
    for (const next of dates(rule.entry.date, rule)) {
      if (next <= today) continue
      result.push({ id, rule, next })
      break
    }
  }
  return result.sort((a, b) => a.next.localeCompare(b.next) || a.rule.ts - b.rule.ts || a.id.localeCompare(b.id))
}

/** Read-only projections with stable IDs. Reloads and simultaneous devices never write extra rows. */
export function recurringEntries<T extends Template>(rules: RecurringRules<T> | undefined, today: string) {
  const rows: (T & { id: string; ts: number; occurrence: Occurrence })[] = []
  for (const [ruleId, rule] of Object.entries(rules ?? {})) {
    if (!usable(rule)) continue
    for (const due of dates(rule.entry.date, rule)) {
      if (due > today) break
      const override = rule.exceptions?.[due]
      if (override === null) continue
      const entry = override ?? { ...rule.entry, date: due }
      rows.push({ ...entry, id: 'repeat:' + ruleId + ':' + due, ts: rule.ts,
        occurrence: { ruleId, due, revision: rule.revision } })
    }
  }
  return rows
}

/** Run on the latest snapshot in a transaction. Only a future segment may be replaced. */
export function applyRecurringChange<T extends Template>(
  current: RecurringRules<T> | undefined, change: RecurringChange<T>,
): RecurringRules<T> {
  const result = { ...current }
  const stale = '定期収支が変更されました。一覧から開き直してください。'
  function insert({ id, rule }: NewRule<T>) {
    if (!/^[a-zA-Z0-9_-]+$/.test(id) || Object.hasOwn(result, id)) throw new Error(stale)
    if (!usable(rule)) throw new Error('定期収支の内容を確認してください。')
    const error = scheduleError(rule.entry.date, rule)
    if (error) throw new Error(error)
    result[id] = rule
  }
  if (change.type === 'start') {
    insert(change)
    return result
  }
  const { ruleId, revision } = change.type === 'once' ? change.occurrence : { ruleId: change.id, revision: change.revision }
  const rule = result[ruleId]
  if (!rule || rule.revision !== revision) throw new Error(stale)
  if (change.type === 'once') {
    const { due } = change.occurrence
    if (!validDate(due) || !recurringEntries({ [ruleId]: rule }, due).some(e => e.occurrence.due === due)) throw new Error(stale)
    result[ruleId] = { ...rule, revision: revision + 1, exceptions: { ...rule.exceptions, [due]: change.entry } }
  } else {
    const { through, replacement } = change
    if (!validDate(through) || !upcoming({ [ruleId]: rule }, through).length) throw new Error(stale)
    if (dateAt(rule.entry.date, rule, 0) <= through) {
      result[ruleId] = { ...rule, endDate: through, revision: revision + 1 }
    } else {
      delete result[ruleId]
    }
    if (replacement) {
      if (replacement.rule.entry.date <= through) throw new Error('次回は明日以降の日付にしてください。')
      insert(replacement)
    }
  }
  return result
}
