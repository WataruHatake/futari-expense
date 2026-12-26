import { monthLabel } from '@/lib/format'
import { IconChevronLeft, IconChevronRight } from './Icons'

export function MonthNavigation({ month, onMove, footer = false, onToday, annual = false }: {
  month: string
  onMove: (step: number) => void
  footer?: boolean
  onToday?: () => void
  annual?: boolean
}) {
  const prefix = footer ? 'cal-' : ''
  const Label = footer ? 'span' : 'h1'
  const controls = footer ? 'cal-grid' : undefined
  const step = annual ? 12 : 1
  const label = annual ? month.slice(0, 4) + '年' : monthLabel(month)
  return (
    <div className="month-navigation" role="group" aria-label={footer ? 'カレンダーの月移動' : annual ? '年を移動' : '月を移動'}>
      <button type="button" id={prefix + 'prev-month'} aria-label={annual ? '前の年' : '前の月'} aria-controls={controls} onClick={() => onMove(-step)}>
        <IconChevronLeft />
      </button>
      <Label className="monthlabel" id={prefix + 'month-label'} aria-live={footer ? 'off' : 'polite'}>
        {onToday ? (
          <button type="button" className="return-today" aria-label={annual ? '今年に戻る' : '今月に戻る'} onClick={onToday}>{label}</button>
        ) : label}
      </Label>
      <button type="button" id={prefix + 'next-month'} aria-label={annual ? '次の年' : '次の月'} aria-controls={controls} onClick={() => onMove(step)}>
        <IconChevronRight />
      </button>
    </div>
  )
}
