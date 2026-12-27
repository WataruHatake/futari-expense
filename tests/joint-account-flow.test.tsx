import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { flush, startTestApp } from './helpers/start-app'

function press(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}
async function save() {
  press('保存')
  await flush()
}
function open() {
  fireEvent.click(screen.getByRole('radio', { name: '貯金額' }))
  press('共同口座')
}

describe('ふたりの共同口座', () => {
  it('開始残高と入出金を共有し、月別の内訳と目標を更新する。家計簿の収支は変えない', async () => {
    const app = await startTestApp({ records: {
      expenses: { lunch: { date: '2026-12-01', category: 'food', amount: 900, payer: 'wataru' } },
    } })
    app.selectTab('分析')
    open()
    press('記録を始める')
    app.input('joint-amount', '２４０，０００')
    app.input('joint-goal', '1,000,000')
    app.input('joint-date', '2026-11-01')
    await save()
    const balance = () => document.querySelector('.account-amount')
    expect(balance()).toHaveTextContent('240,000円')
    for (const [who, amount] of [['わたる', '30000'], ['ゆな', '20000']]) {
      press('入出金を記録')
      press(who)
      app.input('joint-amount', amount)
      await save()
    }
    expect(balance()).toHaveTextContent('290,000円')
    expect(document.querySelector('.account-goal')).toHaveTextContent('29%')
    expect(document.querySelector('.account-goal')).toHaveTextContent('あと710,000円')
    expect(screen.getByLabelText('月別の入出金合計')).toHaveTextContent('わたる30,000円ゆな20,000円引き出し0円')
    expect(screen.getByLabelText('ふたりの入金累計')).toHaveTextContent('わたる30,000円ゆな20,000円')
    press('2026年11月の共同口座の残高 240,000円、明細を表示')
    expect(screen.getByLabelText('ふたりの入金累計')).toHaveTextContent('わたる0円ゆな0円')
    expect(document.querySelector('.account-month')).toHaveTextContent('差引 0円')
    expect(balance()).toHaveTextContent('240,000円')
    press('入出金を記録')
    press('引き出し')
    app.input('joint-amount', '10000')
    app.input('joint-memo', '予約金')
    await save()
    expect(balance()).toHaveTextContent('230,000円')
    press('2026年12月の共同口座の残高 280,000円、明細を表示')
    expect(balance()).toHaveTextContent('280,000円')
    expect(screen.getByLabelText('ふたりの入金累計')).toHaveTextContent('わたる30,000円ゆな20,000円')
    press('口座設定')
    app.input('joint-goal', '280000')
    await save()
    expect(screen.getByText('目標達成！')).toBeInTheDocument()
    press('収支の累計')
    expect(document.querySelector('.savings-row')).toHaveTextContent('12月−900円')
    expect(app.mock.writes.every(w => w.op === 'jointAccount')).toBe(true)
    press('共同口座')
    press('個人')
    await flush()
    fireEvent.click(within(document.querySelector<HTMLElement>('.personal-setup')!).getByText('わたる'))
    await flush()
    expect(screen.queryByText('共同口座')).toBeNull()
    expect(document.querySelector('.savings-row')).toHaveTextContent('12月−900円')
  })

  it('出金超過と保存失敗では入力を残し、修正と削除を残高に反映する', async () => {
    const app = await startTestApp({ records: { settings: { main: {
      jointAccount: { config: { date: '2026-11-01', opening: 5000, goal: null }, entries: {} },
    } } } })
    app.selectTab('分析')
    open()
    expect(screen.queryByRole('progressbar')).toBeNull()
    press('入出金を記録')
    press('引き出し')
    app.input('joint-amount', '6000')
    await save()
    expect(screen.getByText(/口座残高がマイナス/)).toBeInTheDocument()
    expect(app.mock.writes).toEqual([])
    app.input('joint-amount', '4000')
    app.mock.failNextWrite()
    await save()
    expect(screen.getByText(/保存できませんでした/)).toBeInTheDocument()
    expect(screen.getByLabelText('金額')).toHaveValue('4000')
    await save()
    expect(document.querySelector('.account-amount')).toHaveTextContent('1,000円')
    fireEvent.click(document.querySelector('.savings-row')!)
    press('その他の入金')
    app.input('joint-amount', '10')
    app.input('joint-memo', '利息')
    await save()
    expect(document.querySelector('.account-amount')).toHaveTextContent('5,010円')
    fireEvent.click(screen.getByText(/利息/))
    press('この記録を削除')
    press('もう一度タップして削除')
    await flush()
    expect(document.querySelector('.account-amount')).toHaveTextContent('5,000円')
    expect(screen.getByText('この月の入出金はありません。')).toBeInTheDocument()
  })
})
