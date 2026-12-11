import { WEEKDAYS } from './constants'

export function pad(n: number): string {
  return (n < 10 ? '0' : '') + n
}

export function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function todayStr(now: Date = new Date()): string {
  return fmtDate(now)
}

export function monthKeyOf(dateStr: string | null | undefined): string {
  return dateStr ? dateStr.slice(0, 7) : ''
}

export function currentMonthKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-')
  return `${y}年${parseInt(m, 10)}月`
}

export function monthShort(key: string): string {
  return `${parseInt(key.split('-')[1], 10)}月`
}

export function addMonths(key: string, delta: number): string {
  const [y, m] = key.split('-')
  const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1 + delta, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

export function daysInMonth(key: string): number {
  const [y, m] = key.split('-')
  return new Date(parseInt(y, 10), parseInt(m, 10), 0).getDate()
}

export function yen(n: number): string {
  return '¥' + Math.round(n).toLocaleString('ja-JP')
}

export function shortYen(v: number): string {
  if (v >= 10000) {
    const m = v / 10000
    return '¥' + Math.round(m * 10) / 10 + '万'
  }
  return yen(v)
}

export function parseWholeNumber(text: unknown, minimum: number, maximum?: number | null): number | null {
  if (typeof text !== 'string' || text === '' || /[^0-9]/.test(text)) return null
  const value = Number(text)
  if (!Number.isSafeInteger(value) || value < minimum || (maximum != null && value > maximum)) return null
  return value
}

export function uid(): string {
  return 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

export function dateLabel(dateStr: string): string {
  const [y, m, day] = dateStr.split('-')
  const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(day, 10))
  return `${parseInt(m, 10)}月${parseInt(day, 10)}日（${WEEKDAYS[d.getDay()]}）`
}
