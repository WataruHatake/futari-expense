import { useState } from 'react'

import { parseYen } from '@/lib/format'
import { applyAccountChange, matchingDeposits, type AccountChange, type AccountEntry, type JointAccount } from '@/lib/joint-account'
import type { DepositDraft, NoticeLinks } from '@/lib/notice-links'
import { GlassDialog, GlassDialogContent, GlassDialogTitle } from './liquid-glass/glass-dialog'
import { entryLabel, type AccountEditor } from './JointAccountPanel'
import { StatementImport } from './StatementImport'
import { TransferNoticeInput } from './TransferNoticeInput'

interface Props {
  editor: AccountEditor
  account?: JointAccount
  links: NoticeLinks
  today: string
  busy: boolean
  status: { text: string; kind: '' | 'pending' | 'error' }
  onClose: () => void
  onSubmit: (change: AccountChange, afterSave?: () => boolean) => void
  onError: (message: string) => void
}

export function JointAccountDialog({ editor, account, links, today, busy, status, onClose, onSubmit, onError }: Props) {
  const setup = editor.type === 'config'
  const [date, setDate] = useState(editor.previous?.date ?? (setup ? today : editor.presetDate))
  const [amount, setAmount] = useState(setup ? String(editor.previous?.opening ?? 0) : String(editor.previous?.amount ?? ''))
  const [goal, setGoal] = useState(setup ? String(editor.previous?.goal ?? '') : '')
  const [kind, setKind] = useState<AccountEntry['kind'] | null>(setup ? null : editor.previous?.kind ?? null)
  const [memo, setMemo] = useState(setup ? '' : editor.previous?.memo ?? '')
  const [armed, setArmed] = useState(false)
  const [source, setSource] = useState<'manual' | 'notice' | 'csv'>('manual')
  const paste = source === 'notice'
  const [notice, setNotice] = useState<DepositDraft | null>(null)
  const [remember, setRemember] = useState(false)
  const [resetLinks, setResetLinks] = useState(false)
  const [duplicate, setDuplicate] = useState(0)

  function fillNotice(draft: DepositDraft) {
    setDuplicate(0)
    setNotice(draft)
    setDate(draft.date)
    setAmount(draft.amount == null ? '' : String(draft.amount))
    setKind(draft.person)
    setRemember(!!draft.person)
    setSource('manual')
  }

  function submit(change: AccountChange, afterSave?: () => boolean) {
    if (busy) return
    try {
      applyAccountChange(account, change, today)
    } catch (err) {
      onError(err instanceof Error ? err.message : '入力内容を確認してください。')
      return
    }
    onSubmit(change, afterSave)
  }

  function save() {
    const value = parseYen(amount, setup ? 0 : 1)
    if (value == null) return onError(setup ? '開始残高は0円以上の整数で入力してください。' : '金額は1円以上の整数で入力してください。')
    if (setup) {
      const target = parseYen(goal, 1)
      if (goal.trim() && !target) return onError('目標金額は1円以上の整数で入力してください。')
      submit({ ...editor, next: { date, opening: value, goal: target } }, resetLinks ? () => links.save(null, null) : undefined)
    } else {
      if (kind === null) return onError('入金した人、または引き出しを選んでください。')
      const next = { date, amount: value, kind, memo: memo.trim() }
      const matches = account && !editor.previous && kind !== 'withdrawal' ? matchingDeposits(account, next) : undefined
      if (matches && duplicate !== matches) {
        setDuplicate(matches)
        return onError('同じ人・日付・金額の記録があります。別の入金の場合だけ追加してください。')
      }
      const member = kind === 'wataru' || kind === 'yuna' ? kind : null
      const updateLink = notice?.fingerprint && member && (remember || notice.person)
        ? () => links.save(notice.fingerprint, remember ? member : null) : undefined
      submit({ type: 'entry', id: notice?.entryId ?? editor.id, previous: editor.previous, matches, next }, updateLink)
    }
  }

  const title = source === 'csv' ? '明細CSVから入金を記録' : paste ? '振込通知から入力' :
    setup ? '共同口座の設定' : editor.previous ? '入出金を編集' : '入出金を記録'
  return (
    <GlassDialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
      <GlassDialogContent tint={0.95} className="entry-dialog">
        <GlassDialogTitle>{title}</GlassDialogTitle>
        {source === 'csv' && account ? (
          <StatementImport account={account} links={links} today={today} busy={busy} status={status}
            onBack={() => setSource('manual')} onClearStatus={() => onError('')} onSubmit={submit} />
        ) : <>
          <div className="min-h-0 flex-1 overflow-y-auto px-0.5 py-0.5" id="sheet" onChange={() => { setArmed(false); setDuplicate(0) }}>
            {paste && account && <TransferNoticeInput links={links} today={today} account={account} onRead={fillNotice} onBack={() => setSource('manual')} />}
            <div hidden={paste}>
              {!setup && !editor.previous && !notice && account && (
                <div className="notice-actions">
                  <button type="button" className="text-action notice-open" disabled={busy}
                    onClick={() => { onError(''); setSource('notice') }}>振込通知から入力</button>
                  <button type="button" className="text-action notice-open" disabled={busy}
                    onClick={() => { onError(''); setSource('csv') }}>明細CSVから入力</button>
                </div>
              )}
              {notice && <div className="notice-summary">
                <p>振込人　<b>{notice.sender}</b></p>
                <p className="small">{!kind && '入金した人を選んでください。'}
                  {notice.amount === null ? '通知に金額がないため、明細で確認した金額を入力してください。' : '金額を確認してください。'}</p>
                {!notice.fingerprint && <p className="small">サービス名からは誰のお金か分かりません。受取履歴で確認してください。</p>}
                {notice.fingerprint && (kind === 'wataru' || kind === 'yuna') && (
                  <label className="notice-option">
                    <input type="checkbox" checked={remember} disabled={busy} onChange={e => setRemember(e.target.checked)} />
                    次回も{entryLabel(kind)}を自動選択{links.demo ? '（デモ中のみ）' : '（この端末のみ）'}
                  </label>
                )}
              </div>}
              {setup ? (
                <p className="sub">記録を始める直前の残高を入力します。新しく作る口座なら0円で始められます。</p>
              ) : (
                <fieldset className="ratio-field">
                  <legend>{notice ? '入金した人' : '入金した人・引き出し'}</legend>
                  <div className="entry-actions">
                    {(['wataru', 'yuna', 'other', 'withdrawal'] as const).filter(id => !notice || id !== 'withdrawal').map(id => (
                      <button key={id} type="button" className={kind === id ? 'pick active' : 'pick'}
                        aria-pressed={kind === id} disabled={busy} onClick={() => { setKind(id); setArmed(false); setDuplicate(0) }}>
                        {(id === 'wataru' || id === 'yuna') && <span className="dot" style={{ background: 'var(--person-' + id + ')' }} />}
                        {entryLabel(id)}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
              <div className="field expense-amount">
                <label htmlFor="joint-amount">{setup ? '開始残高' : '金額'}</label>
                <div className="amount-wrap">
                  <span className="yen">¥</span>
                  <input type="text" id="joint-amount" inputMode="numeric" disabled={busy} value={amount}
                    onFocus={e => { if (e.target.value === '0') e.target.select() }} onChange={e => setAmount(e.target.value)} />
                </div>
              </div>
              <div className="field">
                <label htmlFor="joint-date">{setup ? '記録開始日' : '日付'}</label>
                <input id="joint-date" type="date" min={setup ? undefined : account?.config.date} max={today} disabled={busy}
                  value={date} onChange={e => setDate(e.target.value)} />
              </div>
              {setup ? (
                <div className="field">
                  <label htmlFor="joint-goal">目標金額（任意）</label>
                  <div className="amount-wrap">
                    <span className="yen">¥</span>
                    <input id="joint-goal" type="text" inputMode="numeric" disabled={busy} value={goal} onChange={e => setGoal(e.target.value)} />
                  </div>
                </div>
              ) : (
                <div className="field">
                  <label htmlFor="joint-memo">メモ（任意）</label>
                  <input id="joint-memo" type="text" maxLength={100} disabled={busy} value={memo} onChange={e => setMemo(e.target.value)} />
                </div>
              )}
              {setup && links.hasLinks() && (
                <label className="notice-option">
                  <input type="checkbox" checked={resetLinks} disabled={busy} onChange={e => setResetLinks(e.target.checked)} />
                  この端末で覚えた振込人の設定を消す
                </label>
              )}
              <p className="small">ふたりに共有されます。銀行への送金や家計簿の収支への反映はありません。</p>
              {!setup && editor.previous && (
                <button type="button" className={'dialog-action dialog-action-danger w-full mt-2' + (armed ? ' armed' : '')}
                  disabled={busy} onClick={() => armed ? submit({ type: 'entry', id: editor.id, previous: editor.previous, next: null }) : setArmed(true)}>
                  {armed ? 'もう一度タップして削除' : 'この記録を削除'}
                </button>
              )}
            </div>
          </div>
          <div className="entry-footer" hidden={paste}>
            <p className={'form-error' + (status.kind === 'pending' ? ' write-pending' : '')} role="status">{status.text}</p>
            <div className="entry-actions">
              <button type="button" className="dialog-action dialog-action-quiet" onClick={onClose}>{busy ? '閉じる（送信は継続）' : 'キャンセル'}</button>
              <button type="button" className="dialog-action dialog-action-primary" disabled={busy || paste} onClick={save}>
                {duplicate ? '別の入金として追加' : '保存'}
              </button>
            </div>
          </div>
        </>}
      </GlassDialogContent>
    </GlassDialog>
  )
}
