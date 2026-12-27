import { webcrypto } from 'node:crypto'
import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createNoticeLinks } from '@/lib/notice-links'
import { makeMemoryStorage } from './helpers/mock-service'
import { flush, startTestApp } from './helpers/start-app'

const input = [
  '入金口座：テスト支店 普通 口座番号0000000', '入金日：2026年12月2日',
  '金額：12,345円', '内容：振込　サンプル ハル', '配信番号：1111111-2222',
].join('\n')

function button(name: string) {
  return screen.getByRole('button', { name })
}

function read(text: string) {
  fireEvent.click(button('入出金を記録'))
  fireEvent.click(button('振込通知から入力'))
  fireEvent.change(screen.getByLabelText('振込入金通知'), { target: { value: text } })
}

async function start() {
  const app = await startTestApp({ records: { settings: { main: {
    jointAccount: { config: { date: '2026-12-01', opening: 0, goal: null }, entries: {} },
  } } } })
  app.selectTab('分析')
  fireEvent.click(screen.getByRole('radio', { name: '貯金額' }))
  fireEvent.click(button('共同口座'))
  return app
}

describe('振込入金通知からの入力', () => {
  beforeEach(() => { vi.stubGlobal('crypto', webcrypto) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('同じ端末・本人限定で名義を覚え、通知IDは二人に共通。記憶の解除とデモも分離する', async () => {
    const storage = makeMemoryStorage()
    const a = createNoticeLinks('alpha', storage)
    const b = createNoticeLinks('beta', storage)
    const draft = (await a.parse(input))!
    expect(draft.person).toBeNull()
    expect(a.save(draft.fingerprint, 'yuna')).toBe(true)
    expect((await createNoticeLinks('alpha', storage).parse(input))?.person).toBe('yuna')
    expect((await b.parse(input))?.person).toBeNull()
    expect((await b.parse(input))?.entryId).toBe(draft.entryId)
    expect((await createNoticeLinks(null, storage).parse(input))?.person).toBeNull()
    expect(storage.getItem('futari-expense.senders.v1.alpha')).not.toMatch(/サンプル|ハル|0000000|1111111-2222/)
    a.save(draft.fingerprint, 'wataru')
    expect((await a.parse(input))?.person).toBe('wataru')
    a.save(null, null)
    expect(a.hasLinks()).toBe(false)
  })

  it('保存前・保存失敗時は自動選択を有効にせず、成功後に名義照合、二重登録防止と金額の再確認が働く', async () => {
    const app = await start()
    read(input)
    await screen.findByText('サンプル ハル')
    expect(screen.getByLabelText('金額')).toHaveValue('12345')
    expect(screen.getByLabelText('日付')).toHaveValue('2026-12-02')
    expect(app.mock.writes).toHaveLength(0)
    fireEvent.click(button('ゆな'))
    fireEvent.click(screen.getByRole('checkbox'))
    app.mock.failNextWrite()
    fireEvent.click(button('保存'))
    await flush()
    expect(app.storage?.getItem('futari-expense.senders.v1.alpha')).toBeNull()
    fireEvent.click(button('保存'))
    await flush()
    expect(document.querySelector('.account-amount')).toHaveTextContent('12,345円')
    expect(JSON.stringify(app.mock.writes)).not.toMatch(/サンプル|ハル|テスト支店|1111111-2222|口座番号/)
    read(input)
    await screen.findByText('この通知はすでに記録されています。')
    fireEvent.change(screen.getByLabelText('振込入金通知'), { target: {
      value: '入金日：2026/12/02\n振込人名：ｻﾝﾌﾟﾙ はる\n金額：12,345円',
    } })
    await screen.findByText('サンプル はる')
    expect(button('ゆな')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button('保存'))
    expect(button('別の入金として追加')).toBeInTheDocument()
    expect(app.mock.writes).toHaveLength(2)
    fireEvent.click(button('別の入金として追加'))
    await flush()
    expect(document.querySelector('.account-amount')).toHaveTextContent('24,690円')
    expect(screen.getByLabelText('ふたりの入金累計')).toHaveTextContent('ゆな24,690円')
  })

  it('COIN+の受け取りを銀行入金と扱わず、銀行通知のサービス名も覚えない', async () => {
    const app = await start()
    read('COIN+\n送金元のニックネーム：ハル\n送金の受け取り日時：2026/12/02\n送金の受け取り金額：500円')
    await screen.findByText(/通知を読み取れませんでした/)
    fireEvent.change(screen.getByLabelText('振込入金通知'), { target: {
      value: '入金日：2026/12/02\n振込依頼人名：ＣＯＩＮ＋\n金額：500円',
    } })
    await screen.findByText(/サービス名からは/)
    fireEvent.click(button('わたる'))
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(app.mock.writes).toHaveLength(0)
    fireEvent.click(button('保存'))
    await flush()
    expect(document.querySelector('.account-amount')).toHaveTextContent('500円')
    expect(app.storage?.getItem('futari-expense.senders.v1.alpha')).toBeNull()
  })

  it('古い通知や名義のない通知は記録しない', async () => {
    const app = await start()
    read(input.replace('2026年12月2日', '2026年11月1日'))
    await screen.findByText('記録開始日から今日までの入金を選んでください。')
    fireEvent.change(screen.getByLabelText('振込入金通知'), { target: { value: '入金日：2026/12/02\n金額：100円' } })
    await screen.findByText(/通知を読み取れませんでした/)
    fireEvent.click(button('手入力に戻る'))
    expect(screen.getByLabelText('金額')).toHaveValue('')
    expect(app.mock.writes).toHaveLength(0)
  })

  it('金額がないあおぞら銀行形式の通知は入力中の金額を消し、金額を補うまで記録しない', async () => {
    const app = await start()
    fireEvent.click(button('入出金を記録'))
    fireEvent.change(screen.getByLabelText('金額'), { target: { value: '999' } })
    fireEvent.click(button('振込通知から入力'))
    const value = '入金日：2026/12/02\n入金口座取扱店：サンプル支店\n振込依頼人名：テスト ハル'
    fireEvent.change(screen.getByLabelText('振込入金通知'), { target: { value } })
    await screen.findByText('テスト ハル')
    expect(screen.getByLabelText('金額')).toHaveValue('')
    expect(screen.getByLabelText('日付')).toHaveValue('2026-12-02')
    fireEvent.click(button('わたる'))
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(button('保存'))
    expect(app.mock.writes).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('金額'), { target: { value: '12000' } })
    fireEvent.click(button('保存'))
    await flush()
    expect(document.querySelector('.account-amount')).toHaveTextContent('12,000円')
    read(value)
    await screen.findByText('テスト ハル')
    expect(button('わたる')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('金額')).toHaveValue('')
    expect(JSON.stringify(app.mock.writes)).not.toMatch(/サンプル支店|テスト ハル/)
  })

  it('手入力済みの入金と出金を除き、振込名義を照合して現金の入金者は手で指定する', async () => {
    const app = await start()
    fireEvent.click(button('入出金を記録'))
    fireEvent.click(button('ゆな'))
    fireEvent.change(screen.getByLabelText('日付'), { target: { value: '2026-12-02' } })
    fireEvent.change(screen.getByLabelText('金額'), { target: { value: '12000' } })
    fireEvent.click(button('保存'))
    await flush()
    const csv = [
      '口座番号,0000000', '番号,日付,取引,お引出金額,お預入金額,摘要',
      '1,2026-12-02,振込,,"12,000",テスト ハル', '2,2026-12-03,入金,,"5,000",ATM',
      '3,2026-12-04,出金,"1,000",,ATM', '4,2026-12-04,振込,,3000,テスト ハル',
      '5,2026-12-05,振込,,4000,ﾃｽﾄ ﾊﾙ', '6,2026-11-01,振込,,200,テスト ハル',
    ].join('\n')
    const open = async (text: string) => {
      fireEvent.click(button('入出金を記録'))
      fireEvent.click(button('明細CSVから入力'))
      const files = [{ arrayBuffer: async () => new TextEncoder().encode(text).buffer }]
      fireEvent.change(screen.getByLabelText('明細CSV'), { target: { files } })
      await screen.findByLabelText('日付（必須）')
      fireEvent.click(button('入金を確認'))
      await screen.findByLabelText('1件目の入金者')
    }
    const person = (index: number) => screen.getByLabelText(index + '件目の入金者')
    const select = (index: number, value: string) => fireEvent.change(person(index), { target: { value } })
    await open(csv)
    expect(screen.getByText(/入金 4件 ・ 出金等 1件 ・ 期間外 1件/)).toBeInTheDocument()
    expect(person(1)).toHaveValue('skip')
    select(3, 'wataru')
    expect(person(4)).toHaveValue('wataru')
    expect(person(2)).toHaveValue('')
    expect(button('2件を記録')).toBeDisabled()
    select(2, 'yuna')
    fireEvent.click(screen.getByRole('checkbox'))
    app.mock.failNextWrite()
    fireEvent.click(button('3件を記録'))
    await flush()
    expect(app.storage?.getItem('futari-expense.senders.v1.alpha')).toBeNull()
    expect(person(2)).toHaveValue('yuna')
    fireEvent.click(button('3件を記録'))
    await flush()
    expect(document.querySelector('.account-amount')).toHaveTextContent('24,000円')
    expect(screen.getByLabelText('ふたりの入金累計')).toHaveTextContent('わたる7,000円')
    expect(screen.getByLabelText('ふたりの入金累計')).toHaveTextContent('ゆな17,000円')
    expect(JSON.stringify(app.mock.writes)).not.toMatch(/0000000|テスト|ﾃｽﾄ|ハル|ATM|摘要/)
    await open(csv + '\n7,2026-12-06,入金,,2000,CT ﾃｽﾄ ﾊﾙ')
    for (const index of [1, 2, 3, 4]) expect(person(index)).toHaveValue('skip')
    expect(person(5)).toHaveValue('wataru')
    select(1, 'wataru')
    fireEvent.click(button('2件を記録'))
    await flush()
    expect(document.querySelector('.account-amount')).toHaveTextContent('38,000円')
  })
})
