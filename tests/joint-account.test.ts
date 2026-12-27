import { describe, expect, it } from 'vitest'

import { createDemoBackend } from '@/lib/backend'
import {
  accountRows, applyAccountChange, memberDeposits, type AccountConfig, type AccountEntry, type JointAccount,
} from '@/lib/joint-account'
import type { RawAppData } from '@/lib/types'
import { createMockFirebaseService } from './helpers/mock-service'

const today = '2026-12-06'
const config: AccountConfig = { date: '2025-12-01', opening: 5000, goal: null }
const payment: AccountEntry = { date: '2025-12-25', kind: 'wataru', amount: 30000, memo: '積立' }
const open = (next = config) => applyAccountChange(undefined, { type: 'config', previous: null, next }, today)
const add = (account: JointAccount, id: string, next: AccountEntry) =>
  applyAccountChange(account, { type: 'entry', id, previous: null, next }, today)

describe('共同口座の入出金と残高', () => {
  it('各自の入金累計は年をまたぎ、引き出し・利息・開始残高を除いて編集や削除に追従する', () => {
    let account = add(open(), 'first', payment)
    const topUp: AccountEntry = { ...payment, date: '2026-01-02', amount: 2000 }
    account = add(account, 'second', topUp)
    account = add(account, 'third', { ...topUp, kind: 'other' })
    account = add(account, 'fourth', { ...topUp, kind: 'withdrawal', amount: 4000 })
    expect(memberDeposits(account, '2025-12')).toEqual({ wataru: 30000n, yuna: 0n })
    expect(memberDeposits(account, '2026-01')).toEqual({ wataru: 32000n, yuna: 0n })
    account = applyAccountChange(account, { type: 'entry', id: 'second', previous: topUp, next: { ...topUp, kind: 'yuna' } }, today)
    expect(memberDeposits(account, '2026-01')).toEqual({ wataru: 30000n, yuna: 2000n })
    account = applyAccountChange(account, { type: 'entry', id: 'first', previous: payment, next: null }, today)
    expect(memberDeposits(account, '2026-01')).toEqual({ wataru: 0n, yuna: 2000n })
  })

  it('開始残高を増減額から外し、記録のない月や年越しにも残高を引き継ぐ', () => {
    expect(accountRows(open(), '2025', '2026-03')).toEqual([{ month: '2025-12', balance: 5000, change: 0 }])
    let account = add(open(), 'a', payment)
    account = add(account, 'b', { ...payment, kind: 'yuna', amount: 20000 })
    account = add(account, 'c', { date: '2026-02-02', kind: 'other', amount: 13, memo: '利息' })
    account = add(account, 'd', { date: '2026-02-20', kind: 'withdrawal', amount: 2000, memo: '出金' })
    expect(accountRows(account, '2024', '2026-03')).toEqual([])
    expect(accountRows(account, '2025', '2026-03')).toEqual([{ month: '2025-12', balance: 55000, change: 50000 }])
    expect(accountRows(account, '2026', '2026-03')).toEqual([
      { month: '2026-01', balance: 55000, change: 0 },
      { month: '2026-02', balance: 53013, change: -1987 },
      { month: '2026-03', balance: 53013, change: 0 },
    ])
    expect(accountRows(account, '2027', '2026-03')).toEqual([])
  })

  it('開始日、目標、残高、明細の日付・金額・種類・メモを確認する', () => {
    for (const patch of [{ opening: -1 }, { opening: 0.5 }, { goal: 0 }, { goal: NaN }, { date: '2025-02-29' }, { date: '2026-12-07' }]) {
      expect(() => open({ ...config, ...patch })).toThrow()
    }
    const account = open({ date: '2024-02-29', opening: 0, goal: 1 })
    expect(add(account, 'id', { ...payment, date: today, amount: 1, memo: 'あ'.repeat(100) }).entries.id.amount).toBe(1)
    for (const patch of [{ amount: 0 }, { amount: -1 }, { amount: 1.1 }, { amount: 2 ** 53 },
      { date: '2024-02-28' }, { date: '2026-02-29' }, { date: '2026-12-07' },
      { kind: 'unknown' as AccountEntry['kind'] }, { memo: 'あ'.repeat(101) }]) {
      expect(() => add(account, 'a', { ...payment, ...patch })).toThrow()
    }
    expect(() => add(account, '__proto__', payment)).toThrow()
    expect(() => add(open(), 'x', { ...payment, amount: Number.MAX_SAFE_INTEGER })).toThrow('1円単位')
    const full = add(account, 'in', { ...payment, amount: Number.MAX_SAFE_INTEGER })
    const empty = add(full, 'out', { ...payment, amount: Number.MAX_SAFE_INTEGER, kind: 'withdrawal' })
    expect(() => add(empty, 'again', payment)).toThrow('月の入出金額')
  })

  it('同日中の入出金は合算し、変更・削除で過去の残高だけが負になる場合も拒否する', () => {
    const withdrawal: AccountEntry = { ...payment, kind: 'withdrawal', amount: 35000 }
    const history = add(add(open(), 'funds', payment), 'later', { ...payment, date: today })
    const account = add(history, 'out', withdrawal)
    expect(accountRows(account, '2025', '2026-12')[0].balance).toBe(0)
    const reordered = { config, entries: { out: withdrawal, ...history.entries } }
    expect(add(reordered, 'extra', payment).entries.out).toEqual(withdrawal)
    expect(() => applyAccountChange(account, { type: 'entry', id: 'funds', previous: payment, next: null }, today))
      .toThrow('2025-12-25')
    expect(() => applyAccountChange(account, { type: 'entry', id: 'out', previous: withdrawal,
      next: { ...withdrawal, date: '2025-12-24' } }, today)).toThrow('2025-12-24')
    expect(() => applyAccountChange(account, { type: 'config', previous: config, next: { ...config, opening: 0 } }, today))
      .toThrow('2025-12-25')
    expect(() => applyAccountChange(account, { type: 'config', previous: config, next: { ...config, date: today } }, today))
      .toThrow('開始日')
    expect(account.entries).toEqual({ ...history.entries, out: withdrawal })
  })

  it('同額を各自で入れられる。同時に登録された同じ人の入金だけは件数を再確認する', () => {
    const account = add(open(), 'first', payment)
    const change = { type: 'entry' as const, id: 'another', previous: null, next: payment, matches: 0 }
    expect(() => applyAccountChange(account, change, today)).toThrow('開き直し')
    const confirmed = applyAccountChange(account, { ...change, matches: 1 }, today)
    expect(memberDeposits(confirmed, '2025-12').wataru).toBe(60000n)
    const both = applyAccountChange(account, { ...change, next: { ...payment, kind: 'yuna' } }, today)
    expect(memberDeposits(both, '2025-12')).toEqual({ wataru: 30000n, yuna: 30000n })
  })

  it('同一明細の古い編集・削除や設定の競合だけを拒否する', () => {
    const account = add(open(), 'a', payment)
    const changed = applyAccountChange(account, { type: 'entry', id: 'a', previous: { ...payment },
      next: { ...payment, memo: '訂正' } }, today)
    expect(() => add(changed, 'a', payment)).toThrow('開き直し')
    for (const next of [null, payment]) {
      expect(() => applyAccountChange(changed, { type: 'entry', id: 'a', previous: payment, next }, today)).toThrow('開き直し')
    }
    const saved = applyAccountChange(changed, { type: 'config', previous: config, next: { ...config, goal: 120000 } }, today)
    expect(saved.entries.a.memo).toBe('訂正')
    for (const previous of [null, config]) {
      expect(() => applyAccountChange(saved, { type: 'config', previous, next: config }, today)).toThrow('開き直し')
    }
    const remove = { type: 'entry' as const, id: 'a', previous: changed.entries.a, next: null }
    const removed = applyAccountChange(saved, remove, today)
    expect(removed).toEqual({ config: saved.config, entries: {} })
    expect(() => applyAccountChange(removed, remove, today)).toThrow('開き直し')
    expect(account.entries.a.memo).toBe('積立')
  })

  it('保存待ちの間の別明細の追加や予算の変更を消さず、アカウント切替後の書き込みを防ぐ', async () => {
    const mock = createMockFirebaseService({ records: { settings: { main: { jointAccount: open() } } } })
    const backend = mock.service.createBackend({ requireServerRead: () => false, onServerReadConfirmed: () => {} })
    const first = mock.holdNextWrite()
    const saving = backend.changeJointAccount({ type: 'entry', id: 'a', previous: null, next: payment })
    const policy = { budget: 10000, leftoverMode: 'carry' as const, ratio: { wataru: 1, yuna: 1 } }
    await backend.saveSettings('2026-03', policy)
    const other: AccountEntry = { ...payment, kind: 'yuna' }
    await backend.changeJointAccount({ type: 'entry', id: 'b', previous: null, next: other })
    first.release()
    await saving
    const second = mock.holdNextWrite()
    const pending = backend.changeJointAccount({ type: 'entry', id: 'b', previous: other, next: null })
    mock.switchUser({ uid: 'beta' })
    second.release()
    await expect(pending).rejects.toThrow('アカウント')
    expect(mock.records.settings.get('main')).toEqual({
      budgetHistory: { '2026-03': policy }, jointAccount: { config, entries: { a: payment, b: other } },
    })
    expect(mock.records.expenses.size).toBe(0)
  })

  it('月初のデモでも未来の入金を作らず、共同口座だけを更新する', async () => {
    const demo = createDemoBackend(new Date(2026, 0, 1))
    const snapshots: RawAppData[] = []
    const stop = demo.start(data => snapshots.push(data))
    const account = snapshots[0].settings.jointAccount!
    const rows = [...accountRows(account, '2025', '2026-01'), ...accountRows(account, '2026', '2026-01')]
    expect(rows).toHaveLength(6)
    expect(rows.at(-1)?.balance).toBe(400000)
    await demo.changeJointAccount({ type: 'entry', id: 'deposit', previous: null, next: payment })
    expect(snapshots[1].settings.jointAccount?.entries.deposit).toEqual(payment)
    expect(snapshots[1].expenses).toEqual(snapshots[0].expenses)
    await expect(demo.changeJointAccount({ type: 'entry', id: 'future', previous: null,
      next: { ...payment, date: '2026-01-02' } })).rejects.toThrow('今日')
    expect(snapshots).toHaveLength(2)
    stop()
  })
})
