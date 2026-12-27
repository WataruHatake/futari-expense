import { describe, expect, it } from 'vitest'

import { decodeStatement, readStatement, statementDeposits } from '@/lib/statement-csv'

function extract(text: string) {
  const { rows, columns } = readStatement(text)
  return statementDeposits(rows, columns)
}

describe('入金明細の読み取り（架空データ）', () => {
  it('UTF-8 と Shift_JIS を読み取り、壊れた文字やバイナリは拒否する', () => {
    expect(decodeStatement(new TextEncoder().encode('\uFEFF日付,入金').buffer)).toBe('日付,入金')
    expect(decodeStatement(new Uint8Array([0x93, 0xfa, 0x95, 0x74, 0x2c, 0x93, 0xfc, 0x8b, 0xe0]).buffer)).toBe('日付,入金')
    for (const bytes of [[0x81], [0xef, 0xbb, 0xbf, 0x93, 0xfa], [0x41, 0, 0x42]]) {
      expect(() => decodeStatement(new Uint8Array(bytes).buffer)).toThrow('UTF-8')
    }
  })

  it('表題・照会情報を除き、取引と摘要の組で名義を判定する。同日同額の2件も保持する', () => {
    const text = [
      '\uFEFFあおぞら銀行　サンプル', '日付,2026/12/05', '口座番号,0000000', '',
      ' 番号 , 日付 ,取引,お引出金額（円）, お預入金額 ,摘要,残高',
      '1,2026/12/1,振込,,"30,000", ｻﾝﾌﾟﾙ ﾊﾙ ,35000',
      '2,2026年12月1日,ﾌﾘｺﾐ,0,３００００,サンプル　ハル,65000',
      '3,20261202,ＡＴＭ,,5000,サンプル ハル,70000',
      '4,2026-12-3,振込,8000,,,62000',
    ].join('\r\n')
    expect(readStatement(text).columns).toEqual({ date: 1, transaction: 2, withdrawal: 3, deposit: 4, description: 5, sender: -1 })
    const { deposits, skipped, invalid } = extract(text)
    expect(deposits.map(d => [d.date, d.amount, d.sender, d.cash])).toEqual([
      ['2026-12-01', 30000, 'サンプル ハル', false], ['2026-12-01', 30000, 'サンプル ハル', false],
      ['2026-12-02', 5000, null, true],
    ])
    expect({ invalid, skipped }).toEqual({ invalid: 0, skipped: 1 })
  })

  it('引用符内の改行・カンマ・エスケープとタブ区切りに対応する', () => {
    const quoted = '取引年月日,入金金額,お取引内容\n2024.2.29,"2,000","メモ""A"",B\n次の行"'
    expect(extract(quoted).deposits[0]).toEqual({
      date: '2024-02-29', amount: 2000, sender: null, cash: false, description: 'メモ"A",B\n次の行',
    })
    const tsv = '取引日\t入金額\t摘要\t出金額\n2025/1/1\t1,000\t振込　ヤマダ ハナ\t0'
    expect(extract(tsv).deposits[0]).toMatchObject({ sender: 'ヤマダ ハナ', amount: 1000 })
    for (const bad of ['1,"2', '1,ab"c', '1,"2"3', '日付,入金\n2026/1/1,1,000', '', '明細']) {
      expect(() => readStatement(bad)).toThrow()
    }
  })

  it('見出しのない最初の入金を残し、金額・残高・重複列は入金と推測しない', () => {
    const { rows, columns, headers } = readStatement('20261201,5000,ﾌﾘｺﾐ ﾔﾏﾀﾞ ﾊﾅ')
    expect(headers).toEqual(['1列目', '2列目', '3列目'])
    expect(columns.deposit).toBe(-1)
    expect(statementDeposits(rows, columns).invalid).toBe(1)
    expect(statementDeposits(rows, { ...columns, date: 0, deposit: 1, description: 2 }).deposits[0])
      .toMatchObject({ sender: 'ヤマダ ハナ', amount: 5000 })
    expect(statementDeposits(rows, { ...columns, date: 0, deposit: 1, withdrawal: 1 }).invalid).toBe(1)
    for (const header of ['日付,残高,金額,入出金額', '日付,預金残高,お預り残高', '日付,入金額,入金金額']) {
      expect(readStatement(header).columns.deposit).toBe(-1)
    }
  })

  it('専用の名義列と明示的な振込の摘要のみを使い、ATMや番号は人名と判定しない', () => {
    const { deposits } = extract([
      '取引日,入金額,振込依頼人名,摘要',
      '2026/1/2,500,振込　サンプル ハナ,定期分',
      '2026/1/2,500,,サンプル ハナ',
      '2026/1/2,500,,振込 1234567',
      '2026/1/2,500,,振込 普通口座1234567',
      '2026/1/2,500,サンプル ハナ,現金',
      '2026/1/2,500,,ﾌﾘｺﾐ ｻﾝﾌﾟﾙ ﾘｸ',
    ].join('\n'))
    expect(deposits.map(d => d.sender)).toEqual(['サンプル ハナ', null, null, null, null, 'サンプル リク'])
    expect(deposits[4].cash).toBe(true)
  })

  it('ことら送金の入金だけを識別し、支払先や取消、名義なしの行は送金人にしない', () => {
    const result = extract([
      '年月日,お支払金額,お預り金額,お取り扱い内容',
      '2026/1/2,,2000,ＣＴ　ｻﾝﾌﾟﾙ ﾊﾅ',
      '2026/1/2,3000,,CT サンプル ハナ',
      '2026/1/3,,500,ことら サンプル リク',
      '2026/1/3,1000,,ことら サンプル リク',
      '2026/1/4,,400,CT', '2026/1/4,,400,ことら送金 取消',
      '2026/1/5,,400,CTFOO', '2026/1/5,,400,ことら',
    ].join('\n'))
    expect(result.deposits.map(d => d.sender)).toEqual(['サンプル ハナ', 'サンプル リク', null, null, null, null])
    expect(result.skipped).toBe(2)
    expect(extract('日付,入金,取引,摘要\n2026/1/7,300,ことら送金,テスト ハナ').deposits[0].sender).toBe('テスト ハナ')
  })

  it('COIN+からの出金は銀行の入金として読み取り、サービス名や出金者を元の送金人と決めつけない', () => {
    const { deposits } = extract([
      '取引日,入金額,摘要,送金人名',
      '2026/1/2,500,振込　ＣＯＩＮ＋,',
      '2026/1/2,500,ｴｱｳｫﾚｯﾄ,テスト ハナ',
      '2026/1/2,500,振込,ｺｲﾝﾌﾟﾗｽ',
      '2026/1/2,500,ことら送金,テスト ハナ',
    ].join('\n'))
    expect(deposits.map(d => d.sender)).toEqual([null, null, null, 'テスト ハナ'])
  })

  it('不正日付、符号、小数、不正な桁区切り、入出金の混在は合計しない', () => {
    const result = extract([
      '日付,お預け入れ金額,お引き出し額', '2025/02/29,100,', '2026/12-1,120,',
      '2026/1/1,+345,', '2026/1/1,-345,', '2026/1/1,123.5,', '2026/1/1,"1,00",',
      '2026/1/1,20,10', '2026/1/1,20,-', '2026/1/1,,100', '2026/1/1,0,', '2026/1/1,9007199254740992,',
    ].join('\n'))
    expect(result).toEqual({ deposits: [], invalid: 9, skipped: 2 })
  })
})
