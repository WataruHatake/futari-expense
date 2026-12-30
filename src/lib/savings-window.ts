import type { SavingsRow } from './analysis'

export const DEFAULT_MONTHS = 6
export const MAX_MONTHS = 24

// Keep month keys rather than array offsets when an earlier entry is added or edited.
export interface SavingsRange {
  focus: string
  end: string
  months: number
}

export interface RangeProps {
  range?: SavingsRange
  onRange: (range: SavingsRange) => void
}

export interface Viewport {
  start: number
  size: number
}

function limitViewport(start: number, size: number, length: number): Viewport {
  size = Math.min(length, MAX_MONTHS, Math.max(1, size))
  return { start: Math.min(length - size, Math.max(0, start)), size }
}

function savingsViewport(rows: readonly SavingsRow[], focus: string, range?: SavingsRange): Viewport {
  const end = range?.focus === focus ? range.end : focus
  const after = rows.findIndex(row => row.month > end)
  const size = range?.months ?? DEFAULT_MONTHS
  return limitViewport((after < 0 ? rows.length : after) - size, size, rows.length)
}

export function savingsWindow(rows: readonly SavingsRow[], focus: string, { range, onRange }: RangeProps) {
  const viewport = savingsViewport(rows, focus, range)
  const visible = rows.slice(viewport.start, viewport.start + viewport.size)
  function show(next: Viewport, nextFocus = focus) {
    const rounded = Math.round(next.size)
    const first = Math.round(next.start + (next.size - rounded) / 2)
    const { start, size } = limitViewport(first, rounded, rows.length)
    if (size) onRange({ focus: nextFocus, end: rows[start + size - 1].month, months: size })
  }
  return { rows, viewport, visible, show }
}

// The point between two fingers stays over the same month as their distance changes.
// For a one-finger pan the distance ratio is 1.
export function scaleViewport(
  initial: Viewport, length: number, from: number, to: number, scale: number,
): Viewport {
  const size = Math.min(MAX_MONTHS, length, Math.max(1, initial.size / scale))
  return limitViewport(initial.start + initial.size * from - size * to, size, length)
}
