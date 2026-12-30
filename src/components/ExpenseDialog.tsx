import { useState, type ReactNode } from 'react'

import { CategoryManager, type CategoryProps } from '@/components/CategoryManager'
import { CategoryIcon } from '@/components/Icons'
import { LedgerSwitch } from '@/components/LedgerScope'
import { GlassDialog, GlassDialogContent, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { RecurringFields, scheduleFor } from '@/components/Recurring'
import { categoryNameKey, inputCategories } from '@/lib/categories'
import { PAYERS, SPLIT_MODES } from '@/lib/constants'
import { currentMonthKey, parseWholeNumber, parseYen, todayStr, yen } from '@/lib/format'
import { burdenOf } from '@/lib/money'
import { scheduleError, validDate, type Frequency, type Schedule, type Upcoming } from '@/lib/recurring'
import type { EntryKind, Expense, ExpenseWriteInput, LedgerScope, PayerId, PersonId, SplitMode } from '@/lib/types'

interface ExpenseDialogProps extends CategoryProps {
  open: boolean
  source: LedgerScope
  destination: LedgerScope
  reflected: boolean
  member?: PersonId
  setup: ReactNode
  onDestination: (destination: LedgerScope) => void
  presetDate?: string
  existing: Expense | null
  viewMonth: string
  now?: Date
  busy: boolean
  status: { text: string; kind: '' | 'pending' | 'error' }
  onClose: () => void
  fromRecurring?: boolean
  series?: Upcoming
  onSubmit: (data: ExpenseWriteInput, schedule?: Schedule) => void
  onDelete: (existingId: string) => void
  onValidationError: (message: string) => void
}

export function ExpenseDialog({
  open,
  source,
  destination,
  reflected,
  member,
  setup,
  onDestination,
  presetDate,
  existing,
  fromRecurring,
  series,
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
  const personal = destination === 'personal'
  const changed = destination !== source
  const moving = isEdit && changed
  const destinationName = personal ? '個人' : 'ふたり'
  const moveNote = series ? '次回から全額を個人に移します。'
    : existing?.occurrence ? 'この回の全額を個人に移します。' : '全額を個人に移し、共有をやめます。'
  const defaultDate = viewMonth === currentMonthKey(effectiveNow) ? todayStr(effectiveNow) : `${viewMonth}-01`
  const initialRawTitle = existing ? existing.title : ''
  const initialSingleLineTitle = initialRawTitle.replace(/[\r\n]+/g, ' ')

  const [date, setDate] = useState(existing?.date ?? presetDate ?? defaultDate)
  const [frequency, setFrequency] = useState<Frequency | ''>(series?.rule.frequency ?? (fromRecurring ? 'monthly' : ''))
  const [endDate, setEndDate] = useState(series?.rule.endDate ?? '')
  const schedule = scheduleFor(frequency, date, endDate, series)
  // A move or private recurring write needs the verified subscription until the transaction finishes.
  const keepOpen = busy && (moving || (personal && !!(schedule || existing?.occurrence)))
  const today = todayStr(effectiveNow)
  const [title, setTitle] = useState(initialSingleLineTitle)
  const [managing, setManaging] = useState(false)
  const [kind, setKind] = useState<EntryKind>(existing?.kind ?? 'expense')
  const [exclude, setExclude] = useState(existing?.excludeFromRatio === true)
  const [expanded, setExpanded] = useState(false)
  const income = kind === 'income'
  const label = income ? '収入' : '支出'
  const available = (type: EntryKind) =>
    inputCategories(categories, type, personal, changed ? undefined : existing?.category, !!schedule || !!existing?.occurrence)
  const choices = available(kind)
  // IDs are local to each ledger. Match by name across ledgers, and keep the original selection on a round trip.
  const [selection, setSelection] = useState<{ scope: LedgerScope; id: string; name?: string }>(
    { scope: source, id: existing?.category ?? choices[0]?.id ?? '' },
  )
  const setCategory = (id: string) => setSelection({ scope: destination, id })
  const chosen = selection.scope === destination ? choices.find(c => c.id === selection.id)
    : choices.find(c => categoryNameKey(c.name) === selection.name)
  const category = chosen?.id ?? (selection.scope === destination ? selection.id : '')
  const changeDestination = (next: LedgerScope) => {
    if (busy || next === destination) return
    if (chosen && selection.scope === destination) setSelection({ ...selection, name: categoryNameKey(chosen.name) })
    setArmedDelete(false)
    setManaging(false)
    setExpanded(false)
    onDestination(next)
  }
  const visibleChoices = expanded ? choices : choices.slice(0, 8)
  if (!expanded && chosen && !visibleChoices.includes(chosen)) visibleChoices[7] = chosen
  const changeKind = (next: EntryKind) => {
    if (kind === next) return
    setKind(next)
    setExpanded(false)
    setCategory(!changed && (existing?.kind ?? 'expense') === next && existing ? existing.category : available(next)[0]?.id ?? '')
    setArmedDelete(false)
    onValidationError('')
  }
  const [amountText, setAmountText] = useState(existing?.amount ? String(existing.amount) : '')
  const [payer, setPayer] = useState<PayerId>(
    existing?.payer === 'yuna' || existing?.payer === 'split' ? existing.payer : !existing && member ? member : 'wataru',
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

  const totalAmount = parseYen(amountText, 1)
  const parsedAmtW = parseYen(amtW, 0)
  const parsedAmtY = parseYen(amtY, 0)
  const pct = parseWholeNumber(pctW, 0, 100)
  const pctOther = parseWholeNumber(pctY, 0, 100)
  const validSplit = splitMode === 'equal' || (splitMode === 'percent'
    ? pct != null && pctOther != null && pct + pctOther === 100
    : parsedAmtW != null && parsedAmtY != null && totalAmount != null && parsedAmtW === totalAmount - parsedAmtY)
  const shares = payer === 'split' && totalAmount != null && validSplit
    ? burdenOf({ amount: totalAmount, payer, splitMode, splitPctWataru: pct, splitAmtWataru: parsedAmtW })
    : null
  const [fixedSide, setFixedSide] = useState<'wataru' | 'yuna'>('wataru')
  const handleAmountChange = (val: string) => {
    setAmountText(val)
    if (splitMode !== 'amount') return
    const fixed = fixedSide === 'wataru' ? parsedAmtW : parsedAmtY
    const t = parseYen(val, 1)
    if (fixed != null && t != null && fixed <= t) {
      if (fixedSide === 'wataru') setAmtY(String(t - fixed))
      else setAmtW(String(t - fixed))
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
    setFixedSide('wataru')
    setAmtW(val)
    const n = parseYen(val, 0)
    if (n != null && totalAmount != null && n <= totalAmount) setAmtY(String(totalAmount - n))
  }

  const handleAmtYChange = (val: string) => {
    setFixedSide('yuna')
    setAmtY(val)
    const n = parseYen(val, 0)
    if (n != null && totalAmount != null && n <= totalAmount) setAmtW(String(totalAmount - n))
  }

  const handleSave = () => {
    if (busy || setup) return
    const amount = totalAmount
    if (!validDate(date)) {
      onValidationError('日付を入力してください。')
      return
    }
    if (series && date <= today) {
      onValidationError('次回は明日以降の日付にしてください。')
      return
    }
    if (schedule) {
      const error = scheduleError(date, schedule)
      if (error) return onValidationError(error)
    }
    if (amount == null) {
      onValidationError('金額は1円以上の整数で入力してください。')
      return
    }
    const unchangedCategory = !changed && category && category === existing?.category && kind === (existing.kind ?? 'expense')
    if (!chosen && !unchangedCategory) {
      onValidationError('カテゴリを選んでください。')
      return
    }
    const data: ExpenseWriteInput = {
      date,
      kind,
      excludeFromRatio: !personal && !income && exclude,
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
    if (!personal && payer === 'split') {
      data.splitMode = splitMode
      if (splitMode === 'percent') {
        const pw = pct
        const py = pctOther
        if (pw == null || py == null || pw + py !== 100) {
          onValidationError('割合は0〜100の整数で、二人の合計が100%になるように入力してください。')
          return
        }
        data.splitPctWataru = pw
      } else if (splitMode === 'amount') {
        const aw = parsedAmtW
        const ay = parsedAmtY
        if (aw == null || ay == null) {
          onValidationError(income ? '受取額を0円以上の整数で入力してください。' : '負担額を0円以上の整数で入力してください。')
          return
        }
        if (aw !== amount - ay) {
          onValidationError(`二人の${income ? '受取額' : '負担額'}の合計を${label}額（${yen(amount)}）に合わせてください。`)
          return
        }
        data.splitAmtWataru = aw
        data.splitAmtYuna = ay
      }
    }
    onSubmit(data, schedule)
  }

  const handleDelete = () => {
    if (!existing || moving || busy) return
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
      {managing && !setup ? (
        <GlassDialogContent key="categories" initialFocus="content" tint={0.95} className="entry-dialog">
          <GlassDialogTitle>{personal ? '個人' : 'ふたり'}の{label}カテゴリ</GlassDialogTitle>
          <CategoryManager
            personal={personal}
            entryKind={kind}
            categories={categories}
            onSaveCategory={onSaveCategory}
            onAdded={id => { setCategory(id); setManaging(false) }}
            onReturn={() => setManaging(false)}
          />
        </GlassDialogContent>
      ) : (
      <GlassDialogContent key="expense" tint={0.95} className="entry-dialog">
        <div className="entry-heading">
          <GlassDialogTitle>
            {fromRecurring ? '定期収支' : '記録'}を{isEdit ? '編集' : '追加'}
          </GlassDialogTitle>
          <LedgerSwitch label="保存先" scope={destination} onChange={changeDestination} disabled={busy} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-0.5 py-0.5" id="sheet">
          {setup ?? <>
          <div className="static-options entry-kind" role="group" aria-label="収支の種類">
            {(['expense', 'income'] as const).map(value => (
              <label key={value}>
                <input className="sr-only" type="radio" name="entry-kind" value={value} checked={kind === value}
                  disabled={busy} onChange={() => changeKind(value)} />
                <span>{value === 'expense' ? '支出' : '収入'}</span>
              </label>
            ))}
          </div>
          {reflected && !personal && <p className="sub">「ふたり」の元の明細を編集します。金額はふたりの合計です。</p>}
          {income && !personal && !changed && !reflected && (
            <p className="sub">この収入は相手にも表示されます。自分だけの収入は「個人」で記録してください。</p>
          )}
          {series && <p className="sub">次回以降の設定です。今日までの明細は変わりません。</p>}
          {existing?.occurrence && <p className="sub">この回だけを変更します。次回以降は一覧の「定期」から変更できます。</p>}
          <div className="field expense-amount">
            <label htmlFor="f-amount">金額</label>
            <div className="amount-wrap">
              <span className="yen">¥</span>
              <input
                type="text"
                id="f-amount"
                autoComplete="off"
                inputMode="numeric"
                disabled={busy}
                placeholder="0"
                value={amountText}
                onChange={(e) => handleAmountChange(e.target.value)}
              />
            </div>
          </div>

          <div className={!isEdit || series ? 'repeat-fields' : undefined}>
            <div className="field">
              <label htmlFor="f-date">{series ? '次回の開始日' : schedule ? '開始日' : '日付'}</label>
              <input
                type="date"
                id="f-date"
                disabled={busy}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            {(!isEdit || series) && <RecurringFields date={date} today={today} schedule={schedule}
              required={!!fromRecurring} disabled={busy} onFrequency={setFrequency} onEnd={setEndDate} />}
          </div>

          <div className="field">
            <label htmlFor="f-title">タイトル（任意）</label>
            <input
              type="text"
              id="f-title"
              autoComplete="off"
              disabled={busy}
              placeholder={income ? '例：12月分' : '例：スーパー買い出し'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field">
            <div className="category-tools">
              <span>カテゴリ</span>
              <button type="button" disabled={busy} onClick={() => setManaging(true)}>追加・編集</button>
            </div>
            {selection.scope !== destination && !chosen && choices.length > 0 &&
              <p className="sub" role="status">保存先に同じカテゴリがないため、選び直してください。</p>}
            {choices.length === 0 && <p className="sub">「追加・編集」からカテゴリを追加または復元してください。</p>}
            <div className="pick-grid" id="f-cats">
              {visibleChoices.map((c) => (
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
                  <span style={{ color: c.color }}><CategoryIcon id={c.id} icon={c.icon} /></span>
                  {c.name}{c.archived && '（削除済み）'}
                </button>
              ))}
            </div>
            {choices.length > 8 && (
              <button type="button" className="more-categories" aria-controls="f-cats" aria-expanded={expanded}
                disabled={busy} onClick={() => setExpanded(!expanded)}>
                {expanded ? '閉じる' : 'すべてのカテゴリ（' + choices.length + '）'}
              </button>
            )}
          </div>

          {!personal && <div className="field">
            <label>{income ? '受け取った人' : '払った人'}</label>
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
                  {income && p.id === 'split' ? 'ふたり' : p.name}
                </button>
              ))}
            </div>
          </div>}

          {!personal && !income && (
            <label className="treat-option">
              <input type="checkbox" id="f-treat" role="switch" disabled={busy} checked={exclude}
                onChange={event => setExclude(event.target.checked)} />
              <span><b>おごり</b><small>デート予算に含め、負担比から外す</small></span>
            </label>
          )}

          {!personal && payer === 'split' && (
            <div className="field" id="f-split">
              <label>{income ? '収入の分け方' : '割り勘の分け方'}</label>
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
                    {validSplit ? '合計が一致しています。' : '片方を入力すると、残りが自動で入ります。'}
                  </p>
                </div>
              )}
              {shares && <div className="split-preview" role="status">
                <span>わたる <b>{yen(shares.wataru)}</b></span>
                <span>ゆな <b>{yen(shares.yuna)}</b></span>
              </div>}
            </div>
          )}

          <div className="field">
            <label htmlFor="f-memo">メモ（任意）</label>
            <textarea
              id="f-memo"
              autoComplete="off"
              rows={2}
              disabled={busy}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
            />
          </div>

          {isEdit && !moving && (
            <div className="mt-2.5">
              <button
                type="button"
                id="f-delete"
                data-glass-pick=""
                disabled={busy}
                className={`dialog-action dialog-action-danger w-full${armedDelete ? ' armed' : ''}`}
                onClick={handleDelete}
              >
              {series ? (armedDelete ? 'もう一度タップして終了' : '今後の繰り返しを終了')
                : existing?.occurrence ? (armedDelete ? 'もう一度タップして削除' : 'この回だけ削除')
                  : armedDelete ? '本当に削除しますか？ 再タップで削除' : 'この' + label + 'を削除'}
              </button>
            </div>
          )}
          </>}
        </div>
        <div className="entry-footer">
          {changed && !setup && (moving || !personal) && (
            <p className="destination-note" role="status">
              {personal ? moveNote : 'タイトルやメモも相手に共有されます。'}
            </p>
          )}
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
              disabled={keepOpen}
            >
              {busy && !keepOpen ? '閉じる（送信は継続）' : 'キャンセル'}
            </button>
            <button
              type="button"
              id="f-save"
              data-glass-pick=""
              disabled={busy || !!setup}
              className="dialog-action dialog-action-primary flex-1"
              onClick={handleSave}
            >
              {moving ? destinationName + 'に移動'
                : series ? '次回から変更' : existing?.occurrence ? 'この回だけ保存' : personal ? '自分だけに保存' : 'ふたりに保存'}
            </button>
          </div>
        </div>
      </GlassDialogContent>
      )}
    </GlassDialog>
  )
}
