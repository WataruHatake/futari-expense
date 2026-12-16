import { useRef, useState } from 'react'

import { GlassDialog, GlassDialogContent, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { PLAN_WHO } from '@/lib/constants'
import { currentMonthKey, parseWholeNumber, todayStr } from '@/lib/format'
import type { Plan, PlanFilterId, PlanWhoId, PlanWriteInput } from '@/lib/types'

interface PlanDialogProps {
  open: boolean
  existing: Plan | null
  presetDate: string | null
  viewMonth: string
  planFilter: PlanFilterId
  now?: Date
  busy: boolean
  status: { text: string; kind: '' | 'pending' | 'error' }
  onClose: () => void
  onSubmit: (data: PlanWriteInput, existingId: string | null) => void
  onDelete: (existingId: string) => void
  onValidationError: (message: string) => void
}

export function PlanDialog({
  open,
  existing,
  presetDate,
  viewMonth,
  planFilter,
  now,
  busy,
  status,
  onClose,
  onSubmit,
  onDelete,
  onValidationError,
}: PlanDialogProps) {
  const titleRef = useRef<HTMLInputElement>(null)
  const effectiveNow = now ?? new Date()
  const isEdit = !!existing
  const defaultDate = viewMonth === currentMonthKey(effectiveNow) ? todayStr(effectiveNow) : `${viewMonth}-01`
  const defaultWho: PlanWhoId =
    existing?.who === 'wataru' || existing?.who === 'yuna' || existing?.who === 'both'
      ? existing.who
      : planFilter === 'all'
        ? 'both'
        : planFilter

  const [date, setDate] = useState(existing?.date ?? presetDate ?? defaultDate)
  const [endDate, setEndDate] = useState(existing?.endDate ?? '')
  const [title, setTitle] = useState(existing?.title ?? '')
  const [who, setWho] = useState<PlanWhoId>(defaultWho)
  const [time, setTime] = useState(existing?.time ?? '')
  const [budgetText, setBudgetText] = useState(
    existing?.plannedBudget != null ? String(existing.plannedBudget) : '',
  )
  const [memo, setMemo] = useState(existing?.memo ?? '')
  const [armedDelete, setArmedDelete] = useState(false)

  const handleSave = () => {
    if (busy) return
    const trimmedTitle = title.trim()
    const plannedBudget = parseWholeNumber(budgetText, 0)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      onValidationError('開始日を入力してください。')
      return
    }
    if (endDate && (!/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < date)) {
      onValidationError('終了日は開始日以降の日付を入力してください。')
      return
    }
    if (!trimmedTitle) {
      onValidationError('予定の内容を入力してください。')
      return
    }
    if (budgetText !== '' && plannedBudget == null) {
      onValidationError('仮予算は0円以上の整数を半角数字で入力してください。')
      return
    }
    const data: PlanWriteInput = {
      date,
      endDate: endDate && endDate !== date ? endDate : null,
      plannedBudget,
      title: trimmedTitle,
      who,
      time: time || '',
      memo: memo.trim(),
    }
    onSubmit(data, existing?.id ?? null)
  }

  const handleDelete = () => {
    if (!existing || busy) return
    if (!armedDelete) {
      setArmedDelete(true)
      return
    }
    onDelete(existing.id)
  }

  const errorClass =
    'form-error' + (status.kind === 'error' ? ' write-error' : status.kind === 'pending' ? ' write-pending' : '')

  return (
    <GlassDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
    >
      <GlassDialogContent initialFocus={() => titleRef.current} tint={0.95} className="entry-dialog">
        <GlassDialogTitle>{isEdit ? '予定を編集' : '予定を追加'}</GlassDialogTitle>
        <div className="min-h-0 flex-1 overflow-y-auto px-0.5 py-0.5" id="sheet">
          <div className="field">
            <label htmlFor="p-title">予定</label>
            <input
              type="text"
              ref={titleRef}
              id="p-title"
              disabled={busy}
              placeholder="例：映画を観に行く"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="plan-dates">
            <div className="field">
              <label htmlFor="p-date">開始日</label>
              <input
                type="date"
                id="p-date"
                disabled={busy}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="p-end-date">終了日（複数日のみ）</label>
              <span className="optional-picker">
                <input
                  type="date"
                  id="p-end-date"
                  min={date}
                  disabled={busy}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
                {!endDate && <span aria-hidden="true">指定なし</span>}
              </span>
            </div>
          </div>

          <div className="field">
            <label>だれの予定</label>
            <div className="segmented" id="p-who">
              {PLAN_WHO.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  data-glass-pick=""
                  disabled={busy}
                  className={`pick${who === w.id ? ' active' : ''}`}
                  aria-pressed={who === w.id}
                  data-pick={w.id}
                  onClick={() => setWho(w.id)}
                >
                  <span className="dot" style={{ background: w.color }} />
                  {w.name}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="p-time">開始時刻（任意）</label>
            <span className="optional-picker">
              <input
                type="time"
                id="p-time"
                disabled={busy}
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
              {!time && <span aria-hidden="true">指定なし</span>}
            </span>
          </div>

          <div className="field">
            <label htmlFor="p-budget">仮予算（予定全体・任意）</label>
            <div className="amount-wrap">
              <span className="yen">¥</span>
              <input
                type="text"
                id="p-budget"
                inputMode="numeric"
                disabled={busy}
                placeholder="例：30000"
                value={budgetText}
                onChange={(e) => setBudgetText(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="p-memo">メモ（任意）</label>
            <input
              type="text"
              id="p-memo"
              disabled={busy}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
            />
          </div>

          {isEdit && (
            <div className="mt-2.5">
              <button
                type="button"
                id="p-delete"
                data-glass-pick=""
                disabled={busy}
                className={`dialog-action dialog-action-danger w-full${armedDelete ? ' armed' : ''}`}
                onClick={handleDelete}
              >
                {armedDelete ? '本当に削除しますか？ 再タップで削除' : 'この予定を削除'}
              </button>
            </div>
          )}
        </div>
        <div className="entry-footer">
          <p className={errorClass} id="p-error" role="status">
            {status.text}
          </p>

          <div className="entry-actions">
            <button
              type="button"
              id="p-cancel"
              data-glass-pick=""
              className="dialog-action dialog-action-quiet flex-1"
              onClick={onClose}
            >
              {busy ? '閉じる（送信は継続）' : 'キャンセル'}
            </button>
            <button
              type="button"
              id="p-save"
              data-glass-pick=""
              disabled={busy}
              className="dialog-action dialog-action-primary flex-1"
              onClick={handleSave}
            >
              保存
            </button>
          </div>
        </div>
      </GlassDialogContent>
    </GlassDialog>
  )
}
