import { catById } from '@/lib/constants'
import { dateLabel, yen } from '@/lib/format'
import { intervals, previewDates, scheduleError, upcoming, type Frequency, type RecurringRules, type Schedule, type Upcoming } from '@/lib/recurring'
import type { ExpenseCategory } from '@/lib/types'
import { CategoryIcon, IconChevronRight, IconPair, IconPerson, IconPlus, IconRepeat } from './Icons'
import { GlassDialog, GlassDialogContent, GlassDialogTitle } from './liquid-glass/glass-dialog'

export function scheduleFor(frequency: Frequency | '', date: string, end: string, series?: Upcoming): Schedule | undefined {
  if (!frequency) return
  const schedule: Schedule = { frequency, endDate: end || null }
  if (series && date === series.next && frequency === series.rule.frequency && (frequency === 'monthly' || frequency === 'yearly')) {
    schedule.anchorDay = series.rule.anchorDay ?? Number(series.rule.entry.date.slice(-2))
  }
  return schedule
}

const fullDate = (date: string) => date.slice(0, 4) + '年' + dateLabel(date)

export function RecurringFields({ date, today, schedule, required, disabled, onFrequency, onEnd }: {
  date: string
  today: string
  schedule?: Schedule
  required: boolean
  disabled: boolean
  onFrequency: (interval: Frequency | '') => void
  onEnd: (date: string) => void
}) {
  const error = schedule && scheduleError(date, schedule)
  const preview = schedule && !error ? previewDates(date, schedule, today) : null
  return (
    <>
      <div className="field">
        <label htmlFor="f-repeat">繰り返し</label>
        <div className="repeat-select">
          <select id="f-repeat" value={schedule?.frequency ?? ''} disabled={disabled}
            onChange={e => onFrequency(e.target.value as Frequency | '')}>
            {!required && <option value="">繰り返さない</option>}
            {Object.entries(intervals).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
          <IconChevronRight />
        </div>
      </div>
      {schedule && <div className="repeat-details">
        <div className="field">
          <label htmlFor="f-repeat-end">終了日（任意）</label>
          <div className="repeat-until">
            <div className="optional-picker">
              <input id="f-repeat-end" type="date" min={date} value={schedule.endDate ?? ''} disabled={disabled}
                onChange={e => onEnd(e.target.value)} />
              {!schedule.endDate && <span aria-hidden="true">終了日なし</span>}
            </div>
            {schedule.endDate && <button type="button" className="text-action" disabled={disabled} onClick={() => onEnd('')}>解除</button>}
          </div>
        </div>
        {preview && <div className="repeat-preview" aria-live="polite">
          <IconRepeat />
          <div>
            <p className="repeat-dates">{preview.first.map((day, i) =>
              <span key={day}>
                {(i === 0 || day.slice(0, 4) !== preview.first[i - 1].slice(0, 4)) && day.slice(0, 4) + '/'}
                {Number(day.slice(5, 7)) + '/' + Number(day.slice(-2))}
              </span>
            )}</p>
            {preview.dueCount > 0
              ? <p>今日までの{preview.dueCount}件を記録します。</p>
              : <p>記録日を迎えた分から収支に含めます。</p>}
          </div>
        </div>}
        {error && <p className="err-text" role="alert">{error}</p>}
      </div>}
    </>
  )
}

function frequencyLabel({ rule }: Upcoming) {
  const day = rule.anchorDay ?? Number(rule.entry.date.slice(-2))
  if (rule.frequency === 'monthly') return '毎月' + day + '日'
  if (rule.frequency === 'yearly') return '毎年' + Number(rule.entry.date.slice(5, 7)) + '月' + day + '日'
  if (rule.frequency === 'weekly') return '毎週' + dateLabel(rule.entry.date).slice(-2, -1) + '曜日'
  return intervals.monthEnd
}

export function RecurringDialog({ personal, rules, categories, today, onClose, onOpen }: {
  personal: boolean
  rules?: RecurringRules
  categories: readonly ExpenseCategory[]
  today: string
  onClose: () => void
  onOpen: (series?: Upcoming) => void
}) {
  const items = upcoming(rules, today)
  return (
    <GlassDialog open onOpenChange={open => { if (!open) onClose() }}>
      <GlassDialogContent initialFocus="content" tint={0.95} className="entry-dialog">
        <GlassDialogTitle className="ledger-dialog-title">
          {personal ? <IconPerson /> : <IconPair />}{personal ? '個人' : 'ふたり'}の定期収支
        </GlassDialogTitle>
        <div className="min-h-0 flex-1 overflow-y-auto px-0.5 py-0.5" id="sheet">
          {items.length ? <>
            <p className="sub">タップで次回以降の設定を変更できます。</p>
            <ul className="repeat-list">
              {items.map(item => {
                const { rule: { entry, endDate }, next, id } = item
                const category = catById(entry.category, categories)
                const income = entry.kind === 'income'
                const name = entry.title.trim() || entry.memo.trim() || category.name
                return (
                  <li key={id}>
                    <button type="button" className="repeat-item" onClick={() => onOpen(item)}>
                      <span className="category-icon" style={{ color: category.color }}>
                        <CategoryIcon id={category.id} icon={category.icon} />
                      </span>
                      <span className="repeat-main">
                        <span className="repeat-name">
                          <b>{name}</b>
                          <b className={income ? 'positive' : undefined}>
                            <span className="sr-only">{income ? '収入' : '支出'}</span>{income ? '＋' : ''}{yen(entry.amount)}
                          </b>
                        </span>
                        <span>{name !== category.name && category.name + '・'}{frequencyLabel(item)}</span>
                        <span>次回 {fullDate(next)}</span>
                        {endDate && <span>{fullDate(endDate)}まで</span>}
                      </span>
                      <IconChevronRight />
                    </button>
                  </li>
                )
              })}
            </ul>
          </> : <div className="repeat-empty">
            <span className="private-mark"><IconRepeat /></span>
            <h3>次回の予定はありません</h3>
            <p className="sub">給与や家賃など、繰り返す収支を登録すると、期日ごとに自動で反映されます。</p>
          </div>}
        </div>
        <div className="entry-actions">
          <button type="button" className="dialog-action dialog-action-quiet flex-1" onClick={onClose}>閉じる</button>
          <button type="button" className="dialog-action dialog-action-primary flex-1 repeat-add" onClick={() => onOpen()}>
            <IconPlus />定期収支を追加
          </button>
        </div>
      </GlassDialogContent>
    </GlassDialog>
  )
}
