import { useState } from 'react'

import { CategoryManager, type CategoryProps } from '@/components/CategoryManager'
import { CategoryIcon } from '@/components/Icons'
import { GlassDialog, GlassDialogContent, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { PAYERS, SPLIT_MODES } from '@/lib/constants'
import { currentMonthKey, parseWholeNumber, todayStr, yen } from '@/lib/format'
import type { Expense, ExpenseWriteInput, PayerId, SplitMode } from '@/lib/types'

interface ExpenseDialogProps extends CategoryProps {
  open: boolean
  existing: Expense | null
  viewMonth: string
  now?: Date
  busy: boolean
  status: { text: string; kind: '' | 'pending' | 'error' }
  onClose: () => void
  onSubmit: (data: ExpenseWriteInput, existingId: string | null) => void
  onDelete: (existingId: string) => void
  onValidationError: (message: string) => void
}

export function ExpenseDialog({
  open,
  existing,
  categories,
  onSaveCategory,
  viewMonth,
  now,
  busy,
  status,
  onClose,
  onSubmit,
  onDelete,
  onValidationError,
}: ExpenseDialogProps) {
  const effectiveNow = now ?? new Date()
  const isEdit = !!existing
  const defaultDate = viewMonth === currentMonthKey(effectiveNow) ? todayStr(effectiveNow) : `${viewMonth}-01`
  const initialRawTitle = existing ? existing.title : ''
  const initialSingleLineTitle = initialRawTitle.replace(/[\r\n]+/g, ' ')

  const [date, setDate] = useState(existing?.date ?? defaultDate)
  const [title, setTitle] = useState(initialSingleLineTitle)
  const [managing, setManaging] = useState(false)
  const choices = categories.filter(c => !c.archived || c.id === existing?.category)
  const [category, setCategory] = useState(existing?.category ?? choices[0]?.id ?? '')
  const [amountText, setAmountText] = useState(existing?.amount ? String(existing.amount) : '')
  const [payer, setPayer] = useState<PayerId>(
    existing?.payer === 'yuna' || existing?.payer === 'split' ? existing.payer : 'wataru',
  )
  const [splitMode, setSplitMode] = useState<SplitMode>(
    existing?.splitMode === 'percent' || existing?.splitMode === 'amount' ? existing.splitMode : 'equal',
  )
  const [pctW, setPctW] = useState(existing?.splitPctWataru != null ? String(existing.splitPctWataru) : '50')
  const [pctY, setPctY] = useState(
    existing?.splitPctWataru != null ? String(100 - (Number(existing.splitPctWataru) || 0)) : '50',
  )
  const [amtW, setAmtW] = useState(existing?.splitAmtWataru != null ? String(existing.splitAmtWataru) : '')
  const [amtY, setAmtY] = useState(existing?.splitAmtYuna != null ? String(existing.splitAmtYuna) : '')
  const [memo, setMemo] = useState(existing?.memo ?? '')
  const [armedDelete, setArmedDelete] = useState(false)

  const totalAmount = parseWholeNumber(amountText, 1)
  const parsedAmtW = parseWholeNumber(amtW, 0)
  const parsedAmtY = parseWholeNumber(amtY, 0)
  const amtNote =
    parsedAmtW != null && parsedAmtY != null && totalAmount != null && Number.isSafeInteger(parsedAmtW + parsedAmtY)
      ? `現在の合計 ${yen(parsedAmtW + parsedAmtY)} ／ 支出額 ${yen(totalAmount)}${parsedAmtW + parsedAmtY === totalAmount ? '（一致しています）' : '（一致していません）'}`
      : '二人の合計が支出額と一致するように入力してください。片方を入力すると、残りが自動で入ります。'

  const handleAmountChange = (val: string) => {
    setAmountText(val)
    if (splitMode === 'amount') {
      const w = parseWholeNumber(amtW, 0)
      const t = parseWholeNumber(val, 1)
      if (w != null && t != null && w <= t) setAmtY(String(t - w))
    }
  }

  const handlePctWChange = (val: string) => {
    setPctW(val)
    const n = parseWholeNumber(val, 0, 100)
    if (n != null) setPctY(String(100 - n))
  }

  const handlePctYChange = (val: string) => {
    setPctY(val)
    const n = parseWholeNumber(val, 0, 100)
    if (n != null) setPctW(String(100 - n))
  }

  const handleAmtWChange = (val: string) => {
    setAmtW(val)
    const n = parseWholeNumber(val, 0)
    if (n != null && totalAmount != null && n <= totalAmount) setAmtY(String(totalAmount - n))
  }

  const handleAmtYChange = (val: string) => {
    setAmtY(val)
    const n = parseWholeNumber(val, 0)
    if (n != null && totalAmount != null && n <= totalAmount) setAmtW(String(totalAmount - n))
  }

  const handleSave = () => {
    if (busy) return
    const amount = parseWholeNumber(amountText, 1)
    if (!date) {
      onValidationError('日付を入力してください。')
      return
    }
    if (amount == null) {
      onValidationError('金額は1円以上の半角数字で入力してください。')
      return
    }
    if (!choices.some(c => c.id === category) && category !== existing?.category) {
      onValidationError('カテゴリを選んでください。')
      return
    }
    const data: ExpenseWriteInput = {
      date,
      category,
      amount,
      payer,
      title: title === initialSingleLineTitle ? initialRawTitle : title.trim(),
      memo: memo.trim(),
      splitMode: null,
      splitPctWataru: null,
      splitAmtWataru: null,
      splitAmtYuna: null,
    }
    if (payer === 'split') {
      data.splitMode = splitMode
      if (splitMode === 'percent') {
        const pw = parseWholeNumber(pctW, 0, 100)
        const py = parseWholeNumber(pctY, 0, 100)
        if (pw == null || py == null || pw + py !== 100) {
          onValidationError('割合は0〜100の整数で、二人の合計が100%になるように入力してください。')
          return
        }
        data.splitPctWataru = pw
      } else if (splitMode === 'amount') {
        const aw = parseWholeNumber(amtW, 0)
        const ay = parseWholeNumber(amtY, 0)
        if (aw == null || ay == null) {
          onValidationError('二人それぞれの負担額を0円以上の半角数字で入力してください。')
          return
        }
        if (aw !== amount - ay) {
          onValidationError(`二人の負担額の合計を支出額（${yen(amount)}）に合わせてください。`)
          return
        }
        data.splitAmtWataru = aw
        data.splitAmtYuna = ay
      }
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
        if (next || busy) return
        if (managing) setManaging(false)
        else onClose()
      }}
    >
      {managing ? (
        <GlassDialogContent key="categories" initialFocus="content" tint={0.95} className="entry-dialog">
          <GlassDialogTitle>支出カテゴリ</GlassDialogTitle>
          <div className="min-h-0 flex-1 overflow-y-auto px-0.5 py-0.5" id="sheet">
            <CategoryManager
              categories={categories}
              onSaveCategory={onSaveCategory}
              onAdded={id => { setCategory(id); setManaging(false) }}
            />
          </div>
          <button type="button" className="dialog-action dialog-action-quiet" onClick={() => setManaging(false)}>
            支出の入力に戻る
          </button>
        </GlassDialogContent>
      ) : (
      <GlassDialogContent key="expense" tint={0.95} className="entry-dialog">
        <GlassDialogTitle>{isEdit ? '支出を編集' : '支出を追加'}</GlassDialogTitle>
        <div className="min-h-0 flex-1 overflow-y-auto px-0.5 py-0.5" id="sheet">
          <div className="field expense-amount">
            <label htmlFor="f-amount">金額</label>
            <div className="amount-wrap">
              <span className="yen">¥</span>
              <input
                type="text"
                id="f-amount"
                inputMode="numeric"
                disabled={busy}
                placeholder="0"
                value={amountText}
                onChange={(e) => handleAmountChange(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="f-date">日付</label>
            <input
              type="date"
              id="f-date"
              disabled={busy}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="f-title">タイトル（任意）</label>
            <input
              type="text"
              id="f-title"
              disabled={busy}
              placeholder="例：スーパー買い出し"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field">
            <div className="category-tools">
              <span>カテゴリ</span>
              <button type="button" disabled={busy} onClick={() => setManaging(true)}>追加・編集</button>
            </div>
            {choices.length === 0 && <p className="sub">「追加・編集」からカテゴリを追加または復元してください。</p>}
            <div className="pick-grid" id="f-cats">
              {choices.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  data-glass-pick=""
                  disabled={busy}
                  className={`pick${category === c.id ? ' active' : ''}`}
                  aria-pressed={category === c.id}
                  data-pick={c.id}
                  onClick={() => setCategory(c.id)}
                >
                  <CategoryIcon id={c.id} emoji={c.emoji} />
                  {c.name}{c.archived && '（削除済み）'}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>払った人</label>
            <div className="segmented" id="f-payers">
              {PAYERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  data-glass-pick=""
                  disabled={busy}
                  className={`pick${payer === p.id ? ' active' : ''}`}
                  aria-pressed={payer === p.id}
                  data-pick={p.id}
                  onClick={() => setPayer(p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          {payer === 'split' && (
            <div className="field" id="f-split">
              <label>割り勘の負担の決め方</label>
              <div className="segmented" id="f-splitmodes">
                {SPLIT_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    data-glass-pick=""
                    disabled={busy}
                    className={`pick${splitMode === m.id ? ' active' : ''}`}
                    aria-pressed={splitMode === m.id}
                    data-pick={m.id}
                    onClick={() => setSplitMode(m.id)}
                  >
                    {m.name}
                  </button>
                ))}
              </div>

              {splitMode === 'percent' && (
                <div id="f-split-pct">
                  <div className="split-cols">
                    <div>
                      <label htmlFor="f-pct-w">わたる（％）</label>
                      <input
                        type="text"
                        id="f-pct-w"
                        inputMode="numeric"
                        disabled={busy}
                        value={pctW}
                        onChange={(e) => handlePctWChange(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="f-pct-y">ゆな（％）</label>
                      <input
                        type="text"
                        id="f-pct-y"
                        inputMode="numeric"
                        disabled={busy}
                        value={pctY}
                        onChange={(e) => handlePctYChange(e.target.value)}
                      />
                    </div>
                  </div>
                  <p className="split-note">片方を入力すると、合計100%になるようもう片方が自動で入ります。</p>
                </div>
              )}

              {splitMode === 'amount' && (
                <div id="f-split-amt">
                  <div className="split-cols">
                    <div>
                      <label htmlFor="f-amt-w">わたる（円）</label>
                      <input
                        type="text"
                        id="f-amt-w"
                        inputMode="numeric"
                        disabled={busy}
                        value={amtW}
                        onChange={(e) => handleAmtWChange(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="f-amt-y">ゆな（円）</label>
                      <input
                        type="text"
                        id="f-amt-y"
                        inputMode="numeric"
                        disabled={busy}
                        value={amtY}
                        onChange={(e) => handleAmtYChange(e.target.value)}
                      />
                    </div>
                  </div>
                  <p className="split-note" id="f-amt-note">
                    {amtNote}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="field">
            <label htmlFor="f-memo">メモ（任意）</label>
            <textarea
              id="f-memo"
              rows={2}
              disabled={busy}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
            />
          </div>

          {isEdit && (
            <div className="mt-2.5">
              <button
                type="button"
                id="f-delete"
                data-glass-pick=""
                disabled={busy}
                className={`dialog-action dialog-action-danger w-full${armedDelete ? ' armed' : ''}`}
                onClick={handleDelete}
              >
                {armedDelete ? '本当に削除しますか？ 再タップで削除' : 'この支出を削除'}
              </button>
            </div>
          )}
        </div>
        <div className="entry-footer">
          <p className={errorClass} id="f-error" role="status">
            {status.text}
          </p>

          <div className="entry-actions">
            <button
              type="button"
              id="f-cancel"
              data-glass-pick=""
              className="dialog-action dialog-action-quiet flex-1"
              onClick={onClose}
            >
              {busy ? '閉じる（送信は継続）' : 'キャンセル'}
            </button>
            <button
              type="button"
              id="f-save"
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
      )}
    </GlassDialog>
  )
}
