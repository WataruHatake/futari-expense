import { Children, type ReactNode } from 'react'

import { dateLabel } from '@/lib/format'

import { GlassDialog, GlassDialogContent, GlassDialogDescription, GlassDialogTitle } from './liquid-glass/glass-dialog'

export function DayRecordPicker({ date, title, children, onClose }: {
  date: string
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const count = Children.count(children)
  return (
    <GlassDialog open onOpenChange={open => { if (!open) onClose() }}>
      <GlassDialogContent initialFocus="content" tint={0.95} className="entry-dialog">
        <GlassDialogTitle>{title}</GlassDialogTitle>
        <GlassDialogDescription className="text-center text-sm">
          {dateLabel(date)}　{count}件
        </GlassDialogDescription>
        <div className="min-h-0 overflow-y-auto px-0.5 py-0.5" id="sheet">
          {count > 0 ? <div className="group-card">{children}</div>
            : <p className="sub text-center">この日の記録はなくなりました。</p>}
        </div>
        <button type="button" className="dialog-action dialog-action-quiet" onClick={onClose}>キャンセル</button>
      </GlassDialogContent>
    </GlassDialog>
  )
}
