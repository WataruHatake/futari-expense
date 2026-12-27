import { describe, expect, it } from 'vitest'

import { buildAnalysisExport } from '@/lib/export'
import { cashflow, personalLedger } from '@/lib/ledger'
import { totalBurden } from '@/lib/money'
import { applyRecurringChange, previewDates, recurringEntries, scheduleError, upcoming, type RecurringRule } from '@/lib/recurring'
import { scheduleFor } from '@/components/Recurring'
import type { ExpenseWriteInput, PersonalInput } from '@/lib/types'

const item: PersonalInput = {
  date: '2024-01-31', kind: 'expense', category: 'rent', title: '月額', memo: '', amount: 10000,
}
const monthly: RecurringRule<PersonalInput> = {
  entry: item, frequency: 'monthly', endDate: null, ts: 1, revision: 1,
}
const days = (rule: RecurringRule<PersonalInput>, through: string) =>
  recurringEntries({ a: rule }, through).map(row => row.date)

describe('定期収支の期日と履歴', () => {
  it('短い月だけ末日に合わせ、翌月は元の日に戻る。最終日も当日なら含める', () => {
    expect(days(monthly, '2024-01-30')).toEqual([])
    expect(days({ ...monthly, endDate: '2024-04-30' }, '2024-06-01')).toEqual([
      '2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30',
    ])
    const annual = { ...monthly, entry: { ...item, date: '2024-02-29' }, frequency: 'yearly' as const }
    expect(days(annual, '2028-02-29')).toEqual(['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'])
    const next = upcoming({ annual }, '2025-01-01')[0]
    const edited = { ...annual, entry: { ...annual.entry, date: next.next }, ...scheduleFor('yearly', next.next, '', next) }
    expect(days(edited, '2028-03-01').at(-1)).toBe('2028-02-29')
  })

  it('毎週と月末の初回・終了・プレビューは実際の記録日と一致する', () => {
    const weekly = { ...monthly, frequency: 'weekly' as const, endDate: '2024-02-20' }
    const expected = ['2024-01-31', '2024-02-07', '2024-02-14']
    expect(days(weekly, '2024-04-01')).toEqual(expected)
    expect(previewDates(item.date, weekly, '2024-02-07')).toEqual({ first: expected, dueCount: 2 })
    expect(upcoming({ weekly }, '2024-02-14')).toEqual([])
    const last = { ...monthly, entry: { ...item, date: '2024-02-03' }, frequency: 'monthEnd' as const }
    expect(days(last, '2024-02-28')).toEqual([])
    expect(days(last, '2024-04-30')).toEqual(['2024-02-29', '2024-03-31', '2024-04-30'])
    expect(scheduleError('2024-02-03', { ...last, endDate: '2024-02-09' })).toContain('初回')
    expect(scheduleError('2023-02-29', monthly)).toContain('開始日')
    expect(days({ ...monthly, entry: { ...item, date: 'invalid' } }, '2024-04-01')).toEqual([])
  })

  it('変更日にかかわらず元の回を識別し、スキップした回を再生成しない。古い画面からの保存も拒否', () => {
    const rules = { a: monthly }
    const original = recurringEntries(rules, '2024-04-01')
    const edit = { type: 'once' as const, occurrence: original[1].occurrence, entry: { ...item, date: '2024-03-02', amount: 700 } }
    const edited = applyRecurringChange(rules, edit)
    expect(() => applyRecurringChange(edited, edit)).toThrow('開き直し')
    const next = recurringEntries(edited, '2024-04-01')
    expect(next.map(e => e.id)).toEqual(original.map(e => e.id))
    expect(next.map(e => e.amount)).toEqual([10000, 700, 10000])
    const skipped = applyRecurringChange(edited, { type: 'once', occurrence: next[1].occurrence, entry: null })
    expect(recurringEntries(skipped, '2024-04-30').map(e => e.date)).toEqual(['2024-01-31', '2024-03-31', '2024-04-30'])
    expect(original[1].amount).toBe(10000)
  })

  it('次回からの変更と終了は過去を維持し、開始前に停止すれば一度も計上しない', () => {
    const initial = applyRecurringChange(undefined, { type: 'start', id: 'a', rule: monthly })
    const stop = { type: 'future' as const, id: 'a', revision: 1, through: '2024-01-30', replacement: null }
    expect(applyRecurringChange(initial, stop)).toEqual({})
    const next = upcoming(initial, '2024-02-01')[0]
    const adjusted = { ...monthly, ...scheduleFor('monthly', next.next, '', next),
      entry: { ...item, amount: 20000, date: next.next } }
    const changed = applyRecurringChange(initial, { ...stop, through: '2024-02-01', replacement: { id: 'b', rule: adjusted } })
    const ended = applyRecurringChange(changed, { ...stop, id: 'b', through: '2024-03-31' })
    expect(recurringEntries(ended, '2025-03-31').map(e => [e.date, e.amount])).toEqual([
      ['2024-01-31', 10000], ['2024-02-29', 20000], ['2024-03-31', 20000],
    ])
    expect(upcoming(ended, '2024-03-31')).toEqual([])
    expect(() => applyRecurringChange(initial, { ...stop, through: '2024-02-01', replacement: { id: 'b', rule: monthly } })).toThrow('明日')
  })

  it('割り勘の定期支出・収入を正しく投影し、共有データを個人の表示名で上書きしない', () => {
    const entry: ExpenseWriteInput = {
      ...item, amount: 1201, payer: 'split', splitMode: 'equal', splitAmtWataru: null, splitAmtYuna: null, splitPctWataru: null,
    }
    const sub: RecurringRule<ExpenseWriteInput> = { frequency: 'monthly', endDate: null, ts: 1, revision: 1, entry }
    const rules = {
      sub, gift: { ...sub, entry: { ...entry, excludeFromRatio: true } },
      refund: { ...sub, entry: { ...entry, kind: 'income' as const, category: 'refund', amount: 300 } },
    }
    const shared = recurringEntries(rules, '2024-02-04')
    const labels = { [shared[0].id]: {
      member: 'wataru' as const, sourceTitle: item.title, sourceCategory: item.category, sourceKind: item.kind,
      title: '自分用の名前', category: 'subscription',
    } }
    const mine = personalLedger([], shared, 'wataru', labels)
    expect(mine.filter(e => e.category === 'subscription')).toHaveLength(1)
    expect(mine[0].title).toBe('自分用の名前')
    expect(personalLedger([], shared, 'yuna', labels)[0].title).toBe(item.title)
    expect(personalLedger([], [{ ...shared[0], title: '更新' }], 'wataru', labels)[0].title).toBe('更新')
    expect(personalLedger([], [{ ...shared[0], category: 'phone' }], 'wataru', labels)[0].category).toBe('phone')
    expect(personalLedger([], [{ ...shared[0], kind: 'income' }], 'wataru', labels)[0].title).toBe(item.title)
    expect(personalLedger([], [{ ...shared[0], amount: 1000 }], 'wataru', labels)[0]).toMatchObject({
      amount: 500, title: '自分用の名前', category: 'subscription',
    })
    expect(cashflow(mine)).toEqual({ income: 150, spending: 1202, balance: -1052 })
    expect(totalBurden(shared)).toEqual({ wataru: 601, yuna: 600 })
    const report = buildAnalysisExport({ mode: 'demo', expenses: shared, plans: [], budgetPolicies: [] })
    expect(report.expenses).toHaveLength(2)
    expect(report.incomes).toHaveLength(1)
    expect(JSON.stringify(report)).not.toContain('自分用の名前')
  })
})
