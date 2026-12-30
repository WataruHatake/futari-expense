import { payerName } from '@/lib/constants'
import { amountInYen, dateLabel, monthKeyOf, monthLabel, uid } from '@/lib/format'
import { accountRows, memberDeposits, type AccountChange, type AccountEntry, type JointAccount } from '@/lib/joint-account'
import { savingsWindow, type RangeProps } from '@/lib/savings-window'

import { IconChevronRight, IconPlus } from './Icons'
import { SavingsChart } from './SavingsChart'

export type AccountEditor =
  | Omit<Extract<AccountChange, { type: 'config' }>, 'next'>
  | (Omit<Extract<AccountChange, { type: 'entry' }>, 'next'> & { presetDate: string })

export interface JointAccountProps {
  account?: JointAccount
  today: string
  onMonth: (month: string) => void
  onOpen: (editor: AccountEditor) => void
}

export function entryLabel(kind: AccountEntry['kind']) {
  if (kind === 'withdrawal') return '引き出し'
  if (kind === 'other') return 'その他の入金'
  return payerName(kind)
}

function BalanceGoal({ balance, goal }: { balance: number; goal: number }) {
  // Never round a nearly-complete goal up to 100%.
  const progress = balance >= goal ? 100 : Number(BigInt(balance) * 100n / BigInt(goal))
  return (
    <div className="account-goal">
      <progress aria-label="貯金の達成率" value={balance} max={goal} />
      <div className="account-line">
        <span>目標 {amountInYen(goal)} ・ {progress}%</span>
        <strong>{balance >= goal ? '目標達成！' : 'あと' + amountInYen(goal - balance)}</strong>
      </div>
    </div>
  )
}

export function JointAccountPanel({ account, today, viewMonth, onMonth, onOpen, range, onRange }:
  JointAccountProps & RangeProps & { viewMonth: string }) {
  if (!account) return (
    <div className="analysis-scroll">
      <section className="card">
        <h2 className="app-h2">ふたりの貯金口座</h2>
        <p className="sub">最初の残高を決めて、ふたりの入金や引き出しを記録しましょう。月ごとの残高と、目標までの金額が分かります。</p>
        <p className="sub">銀行との連携はありません。口座番号は不要です。</p>
        <button type="button" className="dialog-action dialog-action-primary w-full"
          onClick={() => onOpen({ type: 'config', previous: null })}>記録を始める</button>
      </section>
    </div>
  )

  const { config, entries } = account
  const current = monthKeyOf(today)
  const timeline = savingsWindow(accountRows(account, current), viewMonth, { range, onRange })
  const row = timeline.visible.find(r => r.month === viewMonth) ?? timeline.visible.at(-1)
  if (!row) return (
    <div className="analysis-scroll chart-empty">
      <p>表示できる残高はありません。</p>
      <button type="button" className="text-action" onClick={() => onMonth(current)}>今月に戻る</button>
    </div>
  )

  const { month, balance, change } = row
  const deposits = memberDeposits(account, month)
  const records = Object.entries(entries).filter(([, entry]) => monthKeyOf(entry.date) === month)
    .sort(([, a], [, b]) => b.date.localeCompare(a.date))
  const totals = { wataru: 0, yuna: 0, other: 0, withdrawal: 0 }
  for (const [, entry] of records) totals[entry.kind] += entry.amount
  const presetDate = month === current ? today : month === monthKeyOf(config.date) ? config.date : month + '-01'
  return (
    <div className="analysis-scroll joint-account" tabIndex={0} role="region" aria-label="共同口座">
      <div className="group-card account-balance">
        <div className="account-line">
          <span className="small">{month === current ? '記録上の残高' : monthLabel(month) + '末の残高'}</span>
          <button type="button" className="text-action"
            onClick={() => onOpen({ type: 'config', previous: config })}>口座設定</button>
        </div>
        <div className="account-line">
          <div aria-live="polite">
            <div className="account-amount">{amountInYen(balance)}</div>
          </div>
          <button type="button" className="dialog-action dialog-action-primary"
            onClick={() => onOpen({ type: 'entry', id: uid(), previous: null, presetDate })}>
            <IconPlus />入出金を記録
          </button>
        </div>
        {config.goal !== null && <BalanceGoal balance={balance} goal={config.goal} />}
        <div className="account-contributions">
          <h2>{month === current ? 'これまでの入金累計' : monthLabel(month) + 'までの入金累計'}</h2>
          <dl aria-label="ふたりの入金累計">
            {(['wataru', 'yuna'] as const).map(person => (
              <div key={person}>
                <dt><i style={{ background: 'var(--person-' + person + ')' }} />{payerName(person)}</dt>
                <dd>{deposits[person].toLocaleString('ja-JP')}円</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <SavingsChart timeline={timeline} accountMonth={month} onMonth={onMonth} />
      <div className="account-line account-month">
        <h2>{monthLabel(month)}の入出金</h2>
        <span className={change < 0 ? 'negative' : 'positive'}>差引 {change > 0 && '＋'}{amountInYen(change)}</span>
      </div>
      <dl className="cashflow" aria-label="月別の入出金合計">
        {(['wataru', 'yuna', 'other', 'withdrawal'] as const).map(kind => (
          (kind !== 'other' || totals.other !== 0) && <div key={kind}>
            <dt>{(kind === 'wataru' || kind === 'yuna') && <i style={{ background: 'var(--person-' + kind + ')' }} />}
              {entryLabel(kind)}</dt>
            <dd>{amountInYen(totals[kind])}</dd>
          </div>
        ))}
      </dl>
      <div className="savings-list">
        {records.map(([id, entry]) => (
          <button key={id} type="button" className="savings-row"
            onClick={() => onOpen({ type: 'entry', id, previous: entry, presetDate: entry.date })}>
            <span>{entryLabel(entry.kind)}{(entry.kind === 'wataru' || entry.kind === 'yuna') && 'の入金'}
              <small>{dateLabel(entry.date)}{entry.memo && '　' + entry.memo}</small>
            </span>
            <span className={entry.kind === 'withdrawal' ? 'negative' : 'positive'}>
              {entry.kind === 'withdrawal' ? '−' : '＋'}{amountInYen(entry.amount)}
            </span>
            <IconChevronRight />
          </button>
        ))}
        {month === monthKeyOf(config.date) && (
          <div className="savings-row"><span>開始残高<small>{dateLabel(config.date)}</small></span>
            <span>{amountInYen(config.opening)}</span></div>
        )}
      </div>
      {!records.length && <p className="chart-empty">この月の入出金はありません。</p>}
      <p className="small account-note">入金累計には、記録開始から選んだ月までに各自が入れた金額を表示します。開始残高やその他の入金は含まず、引き出しても減りません。口座の入出金は家計簿の収支、予算、負担比には含まれません。</p>
    </div>
  )
}
