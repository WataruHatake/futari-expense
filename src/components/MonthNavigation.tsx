import { monthLabel } from '@/lib/format'
import { IconChevronLeft, IconChevronRight } from './Icons'

export function MonthNavigation({ month, onMove, footer = false }: {
  month: string
  onMove: (step: number) => void
  footer?: boolean
}) {
  const prefix = footer ? 'cal-' : ''
  const Label = footer ? 'span' : 'h1'
  const controls = footer ? 'cal-grid' : undefined
  return (
    <div className="month-navigation" role="group" aria-label={footer ? 'カレンダーの月移動' : '月を移動'}>
      <button type="button" id={prefix + 'prev-month'} aria-label="前の月" aria-controls={controls} onClick={() => onMove(-1)}>
        <IconChevronLeft />
      </button>
      <Label className="monthlabel" id={prefix + 'month-label'} aria-live={footer ? 'off' : 'polite'}>
        {monthLabel(month)}
      </Label>
      <button type="button" id={prefix + 'next-month'} aria-label="次の月" aria-controls={controls} onClick={() => onMove(1)}>
        <IconChevronRight />
      </button>
    </div>
  )
}
