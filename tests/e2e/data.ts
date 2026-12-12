import type { AppUser, RawAppData } from '../../src/lib/types'

// Deliberately fictional records. These are recreated for every browser page.
export const E2E_NOW = '2026-12-12T03:00:00.000Z'
export const E2E_USER: AppUser = {
  uid: 'webkit-test',
  email: 'webkit-test@example.test',
  displayName: 'WebKit 架空ユーザー',
}

export const E2E_DATA: RawAppData = {
  expenses: [
    {
      id: 'expense-food', date: '2026-12-11', category: 'food', amount: 2400,
      payer: 'wataru', title: '架空の食料品', memo: '回帰テスト専用の架空データ', ts: 1796958000000,
    },
    {
      id: 'expense-cafe', date: '2026-12-10', category: 'cafe', amount: 1200,
      payer: 'yuna', title: '架空のカフェ', memo: '', ts: 1796871600000,
    },
    {
      id: 'expense-travel', date: '2026-12-09', category: 'travel', amount: 6000,
      payer: 'split', splitMode: 'equal', title: '架空の交通費', memo: '', ts: 1796785200000,
    },
  ],
  plans: [
    {
      id: 'week-trip', date: '2026-12-11', endDate: '2026-12-14',
      title: '架空温泉旅行', who: 'both', plannedBudget: 18000, time: '', memo: '週をまたぐ架空の予定',
    },
    {
      id: 'month-trip', date: '2026-11-30', endDate: '2026-12-02',
      title: '架空月またぎ旅行', who: 'both', plannedBudget: 9000, time: '', memo: '月をまたぐ架空の予定',
    },
    {
      id: 'single-plan', date: '2026-12-11', endDate: null,
      title: '架空ランチ', who: 'yuna', plannedBudget: 1500, time: '12:00', memo: '',
    },
    {
      id: 'long-plan', date: '2026-12-11', endDate: null,
      title: '架空の長い予定タイトル・表示省略を確認するための打ち合わせ',
      who: 'wataru', plannedBudget: null, time: '15:00', memo: '省略表示の確認用',
    },
  ],
  settings: { budget: 60000, leftoverMode: 'carry', startMonth: '2026-11', ratio: { wataru: 2, yuna: 1 } },
}
