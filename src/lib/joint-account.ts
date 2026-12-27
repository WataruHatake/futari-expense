import type { SavingsRow } from './analysis'
import { monthKeyOf, pad } from './format'
import { validDate } from './recurring'

export interface AccountConfig {
  date: string
  opening: number
  goal: number | null
}

export interface AccountEntry {
  date: string
  kind: 'wataru' | 'yuna' | 'other' | 'withdrawal'
  amount: number
  memo: string
}

export interface JointAccount {
  config: AccountConfig
  entries: Record<string, AccountEntry>
}

export type ImportedDeposit = {
  id: string
  date: string
  amount: number
  kind: Exclude<AccountEntry['kind'], 'withdrawal'>
  matches: number
}

export type AccountChange =
  | { type: 'config'; previous: AccountConfig | null; next: AccountConfig }
  | { type: 'entry'; id: string; previous: AccountEntry | null; next: AccountEntry | null; matches?: number }
  | { type: 'deposits'; next: ImportedDeposit[] }

// The same person may intentionally deposit the same amount twice in a day.
// Keep their confirmation valid only while the number of matching deposits is unchanged.
export function matchingDeposits(account: JointAccount, entry: AccountEntry) {
  return Object.values(account.entries).filter(e =>
    e.kind === entry.kind && e.date === entry.date && e.amount === entry.amount).length
}

// The bank file may not include a stable transaction ID. Check the same-day
// deposit counts again inside the transaction to catch concurrent imports.
export function depositCounts(account: JointAccount) {
  const counts = new Map<string, number>()
  for (const { date, amount, kind } of Object.values(account.entries)) {
    if (kind === 'withdrawal') continue
    const key = date + ':' + amount
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return (date: string, amount: number) => counts.get(date + ':' + amount) ?? 0
}

function delta(entry: AccountEntry) {
  return BigInt(entry.kind === 'withdrawal' ? -entry.amount : entry.amount)
}

// The initial balance, interest and withdrawals have no individual depositor.
export function memberDeposits(account: JointAccount, throughMonth: string) {
  const totals = { wataru: 0n, yuna: 0n }
  for (const { kind, date, amount } of Object.values(account.entries)) {
    if ((kind === 'wataru' || kind === 'yuna') && monthKeyOf(date) <= throughMonth) {
      totals[kind] += BigInt(amount)
    }
  }
  return totals
}

function validate({ config, entries }: JointAccount, today: string) {
  if (!validDate(config.date) || config.date > today) throw new Error('開始日は今日以前の日付にしてください。')
  if (!Number.isSafeInteger(config.opening) || config.opening < 0) {
    throw new Error('開始残高は0円以上の整数で入力してください。')
  }
  if (config.goal !== null && (!Number.isSafeInteger(config.goal) || config.goal < 1)) {
    throw new Error('目標金額は1円以上の整数で入力してください。')
  }

  // There is no posting time. Validate each day's closing balance, even after a backdated edit.
  const changes = new Map<string, bigint>()
  const monthlyTotals = new Map<string, number>()
  for (const entry of Object.values(entries)) {
    const { date, amount, memo, kind } = entry
    if (!validDate(date) || date < config.date || date > today) {
      throw new Error('入出金の日付は開始日から今日までの範囲にしてください。')
    }
    if (!['wataru', 'yuna', 'other', 'withdrawal'].includes(kind)) throw new Error('入出金の種類を確認してください。')
    if (!Number.isSafeInteger(amount) || amount < 1) throw new Error('金額は1円以上の整数で入力してください。')
    if (typeof memo !== 'string' || memo.length > 100) throw new Error('メモは100文字以内で入力してください。')
    // Gross totals in the monthly breakdown can exceed the net balance.
    const bucket = monthKeyOf(date) + kind
    const total = (monthlyTotals.get(bucket) ?? 0) + amount
    if (!Number.isSafeInteger(total)) throw new Error('月の入出金額が大きすぎて1円単位で計算できません。')
    monthlyTotals.set(bucket, total)
    changes.set(date, (changes.get(date) ?? 0n) + delta(entry))
  }
  let balance = BigInt(config.opening)
  for (const date of [...changes.keys()].sort()) {
    balance += changes.get(date)!
    if (balance < 0n) throw new Error(date + 'の口座残高がマイナスになります。')
    if (balance > Number.MAX_SAFE_INTEGER) throw new Error('口座残高が大きすぎて1円単位で計算できません。')
  }
}

/** Compare only the edited item with its original snapshot. Preserve unrelated changes. */
export function applyAccountChange(
  account: JointAccount | undefined, change: AccountChange, today: string,
): JointAccount {
  const stale = '共同口座の内容が変更されました。開き直してください。'
  const entries = { ...account?.entries }
  let config: AccountConfig
  if (change.type === 'config') {
    const current = account?.config
    const { previous } = change
    if (current?.date !== previous?.date || current?.opening !== previous?.opening || current?.goal !== previous?.goal) {
      throw new Error(stale)
    }
    config = change.next
  } else if (change.type === 'deposits') {
    if (!account || !change.next.length) throw new Error(stale)
    config = account.config
    const count = depositCounts(account)
    for (const { id, date, amount, kind, matches } of change.next) {
      if (!/^csv_[a-zA-Z0-9]+$/.test(id) || Object.hasOwn(entries, id) || count(date, amount) !== matches) {
        throw new Error('同じ日付・金額の入金が変更されました。明細を読み直してください。')
      }
      if (kind !== 'wataru' && kind !== 'yuna' && kind !== 'other') throw new Error('入金した人を確認してください。')
      // Never persist raw bank descriptions or names.
      entries[id] = { date, amount, kind, memo: '' }
    }
  } else {
    const { id, previous, next } = change
    if (!account || (!previous && !next) || !/^[a-zA-Z0-9_-]+$/.test(id) || /^__.*__$/.test(id)) throw new Error(stale)
    if (next && change.matches !== undefined && matchingDeposits(account, next) !== change.matches) throw new Error(stale)
    config = account.config
    const current = Object.hasOwn(entries, id) ? entries[id] : undefined
    if (current?.date !== previous?.date || current?.amount !== previous?.amount ||
        current?.kind !== previous?.kind || current?.memo !== previous?.memo) throw new Error(stale)
    if (next) entries[id] = next
    else delete entries[id]
  }
  const result = { config, entries }
  validate(result, today)
  return result
}

/** The opening balance predates this ledger. Only actual deposits and withdrawals count as changes. */
export function accountRows(account: JointAccount, year: string, currentMonth: string): SavingsRow[] {
  const start = monthKeyOf(account.config.date)
  const changes = new Map<string, bigint>()
  let balance = BigInt(account.config.opening)
  for (const entry of Object.values(account.entries)) {
    const month = monthKeyOf(entry.date)
    if (month < year + '-01') balance += delta(entry)
    else if (month.startsWith(year + '-')) changes.set(month, (changes.get(month) ?? 0n) + delta(entry))
  }
  const rows: SavingsRow[] = []
  for (let i = 1; i <= 12; i++) {
    const month = year + '-' + pad(i)
    if (month < start || month > currentMonth) continue
    const change = changes.get(month) ?? 0n
    balance += change
    rows.push({ month, balance: Number(balance), change: Number(change) })
  }
  return rows
}
