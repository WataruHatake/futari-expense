import { describe, expect, it } from 'vitest'

import { budgetPeriod, policyForMonth, readBudgetPolicies } from '@/lib/budget'
import { readCategories } from '@/lib/categories'
import { buildAnalysisExport } from '@/lib/export'
import { parseWholeNumber } from '@/lib/format'
import { JP_HOLIDAYS } from '@/lib/holidays-jp'
import { burdenOf, nextContributionText, splitByRatio } from '@/lib/money'

describe('金額・割り勘・負担比の計算', () => {
  it('金額は半角数字のまま読み取り、符号・小数・指数・範囲外の値は拒否する', () => {
    for (const input of ['', ' ', '-500', '+500', '12.5', '1e3', '1,000', '１２', '5\n', '9007199254740992']) {
      expect(parseWholeNumber(input, 0), input).toBeNull()
    }
    expect(parseWholeNumber('00015', 1)).toBe(15)
    expect(parseWholeNumber('0', 1)).toBeNull()
    expect(parseWholeNumber('0', 0)).toBe(0)
    expect(parseWholeNumber('100', 0, 100)).toBe(100)
    expect(parseWholeNumber('101', 0, 100)).toBeNull()
    expect(parseWholeNumber('9007199254740991', 1)).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('均等割りの端数はわたるに割り当て、旧形式も同じ規則で計算する', () => {
    for (const mode of [{}, { splitMode: 'equal' as const }]) {
      for (const [amount, first] of [
        [1, 1],
        [1000, 500],
        [1001, 501],
        [Number.MAX_SAFE_INTEGER, 4503599627370496],
      ] as const) {
        const burden = burdenOf({ payer: 'split', amount, ...mode })
        expect(burden.wataru).toBe(first)
        expect(burden.yuna).toBe(amount - first)
      }
    }
  })

  it('割合指定は端数と安全な整数の上限付近でも正確な負担額を返す', () => {
    const amounts = [0, 1, 5, 101, 1001, Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER]
    for (const amount of amounts) {
      for (let percent = 0; percent <= 100; percent++) {
        const burden = burdenOf({ payer: 'split', amount, splitMode: 'percent', splitPctWataru: percent })
        const expected = Number((BigInt(amount) * BigInt(percent) + 50n) / 100n)
        expect(burden.wataru).toBe(expected)
        expect(burden.yuna).toBe(amount - expected)
      }
    }
  })

  it('従来の個人払いと金額指定は元の負担額を維持する', () => {
    const cases = [
      [{ payer: 'wataru' }, 550],
      [{ payer: 'yuna' }, 0],
      [{ payer: 'split', splitMode: 'amount' as const, splitAmtWataru: 200 }, 200],
      [{ payer: 'split', splitMode: 'amount' as const, splitAmtWataru: 0 }, 0],
    ] as const
    for (const [expense, first] of cases) {
      const burden = burdenOf({ amount: 550, ...expense })
      expect(burden.wataru).toBe(first)
      expect(burden.yuna).toBe(550 - first)
    }
  })

  it('円未満は最も近い円に丸め、ちょうど半円ならわたるに配分する', () => {
    const max = Number.MAX_SAFE_INTEGER
    const cases: [number, number, number, number][] = [
      [0, 2, 1, 0],
      [1, 1, 2, 0],
      [2, 1, 2, 1],
      [3, 1, 1, 2],
      [max, 0, max, 0],
      [max, max, 0, max],
      [max, max, max, 4503599627370496],
      [max, max - 1, max, 4503599627370495],
      [1, max - 1, max, 0],
    ]
    for (const [amount, w, y, expected] of cases) {
      const share = splitByRatio(amount, { wataru: w, yuna: y })
      expect(share.wataru).toBe(expected)
      expect(share.yuna).toBe(amount - expected)
    }
  })

  it('追加負担の案内文は完全一致・近似・到達不可を区別する', () => {
    expect(nextContributionText({ wataru: 30001, yuna: 0 }, { wataru: 2, yuna: 1 })).toMatch(
      /ゆなが今後の支出をあと約15,001円分負担すると、目標比に近づきます/,
    )
    expect(nextContributionText({ wataru: 1, yuna: 0 }, { wataru: 3, yuna: 1 })).toMatch(
      /目標比までの追加負担は1円未満です/,
    )
    expect(nextContributionText({ wataru: 666, yuna: 333 }, { wataru: 2, yuna: 1 })).toMatch(
      /現在の負担は目標比どおりです/,
    )
    expect(nextContributionText({ wataru: 0, yuna: 200 }, { wataru: 1, yuna: 0 })).toMatch(
      /今後の支出だけでは目標比にできません/,
    )
    expect(nextContributionText({ wataru: 501, yuna: 500 }, { wataru: 1, yuna: 1 })).toMatch(
      /ゆなが今後の支出をあと1円分負担すると、目標比になります/,
    )
  })
})

describe('予算ポリシー・繰越・貯金・祝日・JSON出力', () => {
  it('繰越と貯金の切替履歴と当月未確定残額の非繰越を正しく計算する', () => {
    const policies = readBudgetPolicies(
      {
        budgetHistory: {
          '2026-09': { budget: 30000, leftoverMode: 'carry' },
          '2026-10': { budget: 40000, leftoverMode: 'save' },
          '2026-11': { budget: 10000, leftoverMode: 'carry' },
        },
      },
      [],
      '2026-12',
    )
    const expenses = [
      { date: '2026-09-10', amount: 20000 },
      { date: '2026-10-10', amount: 35000 },
      { date: '2026-11-10', amount: 11000 },
    ]
    expect(budgetPeriod(policies, expenses, '2026-12', '2026-12')).toEqual({ carryIn: 0, savings: 15000 })
    expect(budgetPeriod(policies, expenses, '2026-10', '2026-12').carryIn).toBe(10000)
    expect(policyForMonth(policies, '2026-08').month).toBeUndefined()
  })

  it('内閣府の祝日データは振替休日と祝日にはさまれた休日を含む', () => {
    expect(JP_HOLIDAYS['2026-09-22']).toBe('休日')
    expect(JP_HOLIDAYS['2026-02-23']).toBe('天皇誕生日')
    expect(JP_HOLIDAYS['2027-01-01']).toBe('元日')
  })

  it('分析用JSONはスキーマv2の契約を満たし個人情報を含まない', () => {
    const data = buildAnalysisExport({
      mode: 'firebase',
      expenses: [
        { id: 'lunch', date: '2026-11-20', amount: 1001, category: 'food', payer: 'split', title: '夕食', memo: '' },
      ],
      plans: [
        { id: 'trip', date: '2026-12-31', endDate: '2027-01-02', title: '温泉旅行', who: 'both', plannedBudget: 35000 },
        { id: 'free', date: '2027-04-04', title: '花見', who: 'both', plannedBudget: 0 },
      ],
      budgetPolicies: [
        { month: '2026-11', budget: 30000, leftoverMode: 'save', ratio: { wataru: 1, yuna: 1 } },
      ],
    })
    expect(data.schemaVersion).toBe(2)
    expect(data.source).toBe('shared')
    expect(data.currency).toBe('JPY')
    expect(data.expenses[0].paidBy).toEqual({ wataru: 501, yuna: 500 })
    expect(data.plans[0].plannedBudget).toBe(35000)
    expect(data.plans[1].plannedBudget).toBe(0)
  })
})

it('標準カテゴリの絵文字変更や独自カテゴリの削除後も、JSONは当時のカテゴリ名を含む', () => {
  const categories = readCategories({
    food: { emoji: '🍕' },
    custom_1: { name: '習い事', emoji: '🎹', archived: true },
    custom_2: { name: ' ', emoji: '🚴' },
  })
  expect(categories[0]).toMatchObject({ id: 'dining', name: '外食費', emoji: '🍕' })
  expect(categories.some(c => c.id === 'custom_2')).toBe(false)
  const data = buildAnalysisExport({
    categories, mode: 'firebase', plans: [], budgetPolicies: [],
    expenses: [{ id: 'abc', date: '2026-11-11', category: 'custom_1', payer: 'wataru', amount: 5000, title: '', memo: '' }],
  })
  expect(data.expenses[0]).toMatchObject({ category: '習い事', amount: 5000 })
})
