import { describe, expect, it } from 'vitest'
import { parseTransferNotice, senderKey } from '@/lib/transfer-notice'

const detailed = [
  '【三井住友銀行】振込入金のお知らせ',
  'オカ　アキさま',
  '入金口座　：　架空支店　普通　口座番号0000000',
  '入金日　：　２０２６年１月２日',
  '金額\t：\t３０，０００円',
  '内容　：　振込　ｶﾜﾀﾞ　　ﾊﾙ',
  '2026年1月2日12時30分現在（配信番号：１２３４５６７－８９０１）',
  '詳しくは入出金明細をご確認ください。',
].join('\r\n')
const generic = '入金日: 2024/02/29\n入金金額: 7,500 円\nご依頼人名: サトウ アオイ'
const aozora = [
  '【あおぞら銀行】振込入金のお知らせ',
  '入金口座取扱店：架空支店（123）',
  '入金日：２０２６年　１月　２日（金）',
  '振込依頼人名：ﾃｽﾄ　ﾊﾙ',
].join('\n')

describe('振込入金の通知を端末内で読み取る', () => {
  it('あおぞら銀行を想定した入金通知では取扱店の番号や残高を取り込まず金額を未入力にする', () => {
    const expected = { date: '2026-01-02', amount: null, sender: 'テスト ハル', reference: null }
    expect(parseTransferNotice(aozora + '\n口座残高：82,000円')).toEqual(expected)
    expect(parseTransferNotice('【入金口座取扱店】\n123\n【入 金 日】\n 2026 / 1 / 2 （金曜日）\n[振込依頼人名]\nテスト ハル')).toEqual(expected)
    expect(parseTransferNotice('■ お振込ご依頼人名： テスト ハル\r\n■ 振込入金日 2026-1-2(金)')).toEqual(expected)
    expect(parseTransferNotice('【入金日】2026/1/2\n〈お振込人名〉テスト ハル')).toEqual(expected)
    expect(parseTransferNotice('振込 入金日：2026/1/2\nご依頼人名\n：\nテスト ハル')).toEqual(expected)
    expect(parseTransferNotice(aozora + '\n【金額】\n 1,200円')).toEqual({ ...expected, amount: 1200 })
  })

  it('金額欄が空・不正な場合や振込人・入金日が不明な場合は金額省略として扱わない', () => {
    for (const extra of ['金額：', '振込金額：0', '入金金額：未定', '金額 -100円', '入金額：1,20円',
      '振込依頼人名：テスト', '入金日：2026/1/2', '振込取消', '金額：\n入金口座取扱店：999', '1,200 円']) {
      expect(parseTransferNotice(aozora + '\n' + extra)).toBeNull()
    }
    for (const bad of ['振込人名：テスト ハル', '入金日：2026-01-02\n内容：振込 テスト ハル',
      '振込日：2026/01/02\n振込依頼人名：テスト', '入金日：2026-01-02\n振込依頼人名：\n入金口座取扱店：999']) {
      expect(parseTransferNotice(bad)).toBeNull()
    }
  })

  it('明細の入金日、金額、振込人、配信番号だけを返し、宛名や受取口座は含めない', () => {
    expect(parseTransferNotice(detailed)).toEqual({
      date: '2026-01-02', amount: 30000, sender: 'カワダ ハル', reference: '1234567-8901',
    })
  })

  it('明記された日付と金額、依頼人名を順不同で読み取る', () => {
    expect(parseTransferNotice(generic)).toEqual({
      date: '2024-02-29', amount: 7500, sender: 'サトウ アオイ', reference: null,
    })
    const notice = '振込人名　テスト 花\n振込入金日　2025-4-3\n振込金額 ￥５００'
    expect(parseTransferNotice(notice)).toEqual({ date: '2025-04-03', amount: 500, sender: 'テスト 花', reference: null })
    expect(parseTransferNotice(generic.replace('ご依頼人名', '振込依頼人名'))?.sender).toBe('サトウ アオイ')
  })

  it('半角カナ・ひらがな・英数字・空白の表記ゆれを吸収し、別の名義を区別する', () => {
    expect(senderKey('かわせ　ﾘｮｳｼﾞ ａＢ９')).toBe('カワセリョウジAB9')
    expect(senderKey('サトウ アオイ')).not.toBe(senderKey('サトウ アオ'))
    expect(senderKey('オオタ')).not.toBe(senderKey('オータ'))
  })

  it('複数件、重複項目、欠けた項目や誤形式を拒否する', () => {
    for (const extra of [detailed, generic, '振込入金日: 2026/1/2', '入金額: 30000', '振込人名: ホカ', '配信番号: 1', '金額:']) {
      expect(parseTransferNotice(detailed + '\n' + extra)).toBeNull()
    }
    for (const bad of ['2025/2/29', '2024/2-15', '2026/13/10', '2026年2月31日', '']) {
      expect(parseTransferNotice(generic.replace('2024/02/29', bad))).toBeNull()
    }
    for (const bad of ['0', '-3500', '100,0', '1.5', '9007199254740992', '']) {
      expect(parseTransferNotice(generic.replace('7,500', bad))).toBeNull()
    }
    expect(parseTransferNotice(detailed.replace('１２３４５６７－８９０１', ''))).toBeNull()
  })

  it('振込先や受取人・口座情報を依頼人にせず、出金や取消、合計だけの通知も取り込まない', () => {
    for (const label of ['振込先', 'お受取人名', '入金口座', '口座名義', '宛名', '']) {
      expect(parseTransferNotice(generic.replace('ご依頼人名', label))).toBeNull()
    }
    for (const subject of ['振込受付のお知らせ', '振込手続きが完了', '振り込みの受付', '振込取消', '組戻し', '入金合計', '入金予定', '出金のお知らせ']) {
      expect(parseTransferNotice(subject + '\n' + generic)).toBeNull()
    }
    expect(parseTransferNotice(generic.replace('入金金額:', ''))).toBeNull()
    expect(parseTransferNotice(detailed.replace('内容', 'お受取人'))).toBeNull()
    expect(parseTransferNotice(detailed.replace('振込　ｶﾜﾀﾞ　　ﾊﾙ', '振込　普通口座0000000'))).toBeNull()
  })
})
