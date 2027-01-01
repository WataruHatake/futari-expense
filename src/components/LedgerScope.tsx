import { useEffect, useState } from 'react'

import { payerName } from '@/lib/constants'
import { amountInYen, yen } from '@/lib/format'
import { cashflow, signedYen, type LedgerItem } from '@/lib/ledger'
import { PRIVATE_UNAVAILABLE } from '@/lib/personal-backend'
import type { LedgerScope, PersonId, PersonalBackend, PersonalData } from '@/lib/types'
import { IconPair, IconPerson } from './Icons'

interface State {
  backend: PersonalBackend
  data?: PersonalData
  failed?: boolean
}

// Never show the previous subscriber's data while the next account is loading.
export function usePersonalLedger(backend: PersonalBackend | null) {
  const [state, setState] = useState<State>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setState(undefined)
    if (!backend) return
    let active = true
    const stop = backend.start(
      data => { if (active) setState({ backend, data }) },
      () => { if (active) setState({ backend, failed: true }) },
    )
    return () => { active = false; stop() }
  }, [backend, attempt])
  const current = state?.backend === backend ? state : undefined
  return {
    data: current?.data,
    failed: !!current?.failed,
    retry: () => setAttempt(v => v + 1),
  }
}

export function LedgerSwitch({ scope, onChange, label = '家計簿の切り替え', disabled }: {
  scope: LedgerScope; onChange: (next: LedgerScope) => void; label?: string; disabled?: boolean
}) {
  return (
    <div className="ledger-switch" role="group" aria-label={label}>
      <button type="button" disabled={disabled} aria-pressed={scope === 'shared'} onClick={() => onChange('shared')}>
        <IconPair />ふたり
      </button>
      <button type="button" disabled={disabled} aria-pressed={scope === 'personal'} onClick={() => onChange('personal')}>
        <IconPerson />個人
      </button>
    </div>
  )
}

export function PersonalSetup({ data, failed, retry, onSave, onCancel }: {
  data?: PersonalData
  failed: boolean
  retry: () => void
  onSave: (id: PersonId) => Promise<void>
  onCancel?: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  async function select(id: PersonId) {
    if (pending) return
    setPending(true)
    setError(false)
    try { await onSave(id) }
    catch { setError(true) }
    finally { setPending(false) }
  }
  return (
    <section className="card personal-setup">
      <span className="private-mark"><IconPerson /></span>
      {failed ? (
        <>
          <h2 className="app-h2">個人の家計簿を開けません</h2>
          <p className="sub" role="alert">{PRIVATE_UNAVAILABLE}</p>
          <button className="dialog-action dialog-action-quiet" type="button" onClick={retry}>再読み込み</button>
        </>
      ) : !data ? <p role="status">本人限定の保存先を確認中…</p> : (
        <>
          <h2 className="app-h2">あなたはどちらですか？</h2>
          <p className="sub">ふたりの記録から、自分が支払った分と受け取った分を自動で反映します。割り勘も自分の分だけです。</p>
          <div className="entry-actions">
            {(['wataru', 'yuna'] as const).map(id => (
              <button key={id} type="button" className="pick" disabled={pending} onClick={() => select(id)}>
                <span className="dot" style={{ background: 'var(--person-' + id + ')' }} />
                {payerName(id)}
              </button>
            ))}
          </div>
          <p className="small">個人で入力した内容は、このログインアカウントだけに保存されます。名前を変えても相手の個人記録は表示されません。</p>
          {pending && <p role="status">保存中…</p>}
          {error && <p className="err-text" role="alert">設定を保存できませんでした。もう一度お試しください。</p>}
          {onCancel && <button type="button" className="text-action" onClick={onCancel} disabled={pending}>キャンセル</button>}
        </>
      )}
    </section>
  )
}

export function CashflowSummary({ entries, label, statement = false }: {
  entries: readonly LedgerItem[]
  label: string
  statement?: boolean
}) {
  const currency = statement ? amountInYen : yen
  const { income, spending, balance } = cashflow(entries)
  return (
    <dl className={statement ? 'cashflow statement-totals' : 'cashflow'} aria-label={label}>
      <div><dt>収入</dt><dd className="positive">{currency(income)}</dd></div>
      <div><dt>支出</dt><dd>{currency(spending)}</dd></div>
      <div><dt>収支</dt><dd className={balance < 0 ? 'negative' : ''}>{statement ? amountInYen(balance) : signedYen(balance)}</dd></div>
    </dl>
  )
}

export function PersonalSummary({ entries, member, onChange }: {
  entries: readonly LedgerItem[]
  member: PersonId
  onChange: () => void
}) {
  const shared = cashflow(entries.filter(e => e.sharedTotal != null))
  const { income, spending, balance } = cashflow(entries)
  return (
    <section className="budget-card personal-summary" aria-label="個人の月間収支">
      <div className="personal-heading">
        <h2>自分の収支</h2>
        <button type="button" onClick={onChange} aria-label="自分の名前を変更"><IconPerson />{payerName(member)}・変更</button>
      </div>
      <b id="personal-balance" className={'balance' + (balance < 0 ? ' negative' : '')}>{signedYen(balance)}</b>
      <div className="budget-totals">
        <span>収入 <b id="personal-income">{yen(income)}</b></span>
        <span>支出 <b id="personal-spending">{yen(spending)}</b></span>
      </div>
      <div className="reflected-summary">
        <IconPair />
        <span>ふたりから反映</span>
        <span>{shared.income > 0 && '収入 ' + yen(shared.income) + ' ／ '}支出 {yen(shared.spending)}</span>
      </div>
    </section>
  )
}
