import { pad, parseYen } from './format'
import { validDate } from './recurring'
import { isWalletPayout } from './transfer-notice'

export type StatementColumns = {
  date: number
  deposit: number
  withdrawal: number
  description: number
  sender: number
  transaction: number
}

export interface StatementDeposit {
  date: string
  amount: number
  sender: string | null
  cash: boolean
  description: string
}

export function decodeStatement(bytes: ArrayBuffer): string {
  const bom = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 3))
  const utf8 = bom[0] === 0xef && bom[1] === 0xbb && bom[2] === 0xbf
  for (const encoding of utf8 ? ['utf-8'] : ['utf-8', 'shift_jis']) {
    try {
      const text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
      if (!/[\0\uFFFD]/.test(text)) return text
    } catch { /* Try the other supported encoding. */ }
  }
  throw new Error('明細を読み取れません。UTF-8 または Shift_JIS のCSVを選んでください。')
}

// An unquoted tab separates spreadsheet cells even if the amounts include commas.
function parseRows(text: string) {
  const separator = text.replace(/"(?:[^"]|"")*"/g, '').includes('\t') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  let closed = false
  const badQuote = 'CSVの引用符を確認してください。'
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === undefined) throw new Error(badQuote)
      if (ch !== '"') value += ch
      else if (text[i + 1] === '"') { value += '"'; i++ }
      else { quoted = false; closed = true }
    } else if (ch === separator || ch === '\n' || ch === undefined) {
      row.push(value.trim())
      value = ''
      closed = false
      if (ch !== separator) {
        if (row.some(Boolean)) rows.push(row)
        row = []
      }
    } else if (ch === '"') {
      if (closed || value.trim()) throw new Error(badQuote)
      quoted = true
    } else if (closed && ch.trim()) throw new Error(badQuote)
    else value += ch
  }
  return rows
}

// These are column suggestions, not a fixed per-bank layout. Never infer a
// deposit from a balance, a signed net amount, or an ambiguous pair of columns.
const labels = {
  date: /^(?:日付|年月日|入金日|振込入金日|勘定日|お?取引(?:日|年月日|日付))$/,
  deposit: /^(?:ご?入金|お?預(?:け?入れ?|か?り))(?:金?額)?$/,
  withdrawal: /^(?:ご?出金|お?引き?出し?|お?支払い?)(?:金?額)?$/,
  description: /^(?:摘要|備考|内容|お?取引(?:内容|摘要)|お?取り?扱い?内容)$/,
  sender: /^(?:振込依頼人名?|振込人(?:名義|名)?|振込名義人?|ご?依頼人名|送金(?:名義)?人名)(?:\(カナ\))?$/,
  transaction: /^(?:お?取引(?:区分|種別|種類)?|種別)$/,
}

export function readStatement(text: string) {
  const rows = parseRows(text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'))
  if (!rows.length) throw new Error('明細が空です。')
  const columns: StatementColumns = { date: -1, deposit: -1, withdrawal: -1, description: -1, sender: -1, transaction: -1 }
  const keys = Object.keys(labels) as (keyof StatementColumns)[]
  let headers: string[] | undefined
  for (const [i, row] of rows.entries()) {
    const names = row.map(name => name.normalize('NFKC').replace(/\s/g, '').replace(/(?:\(円\)|円)$/, ''))
    if (row.length >= 2 && names.some(name => labels.date.test(name)) && !row.some(statementDate)) {
      headers = row
      for (const key of keys) {
        const indexes = names.flatMap((name, index) => labels[key].test(name) ? [index] : [])
        if (indexes.length === 1) columns[key] = indexes[0]
      }
      rows.splice(0, i + 1)
      break
    }
  }
  const width = headers?.length ?? rows[0].length
  if (width < 2) throw new Error('日付と入金額の列があるCSVを選んでください。')
  // A misplaced comma can turn 10,000 into 10. Do not process a shifted row.
  if (rows.some(row => row.length !== width)) throw new Error('明細の列数がそろっていません。金額の区切りやCSVの形式を確認してください。')
  return { headers: Array.from({ length: width }, (_, i) => headers?.[i] || (i + 1) + '列目'), rows, columns }
}

function statementDate(value: string) {
  const text = value.normalize('NFKC')
  const parts = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
    ?? /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(text)
    ?? /^(\d{4})\.(\d{1,2})\.(\d{1,2})$/.exec(text)
    ?? /^(\d{4})年(\d{1,2})月(\d{1,2})日$/.exec(text)
    ?? /^(\d{4})(\d{2})(\d{2})$/.exec(text)
  if (!parts) return null
  const date = parts[1] + '-' + pad(Number(parts[2])) + '-' + pad(Number(parts[3]))
  return validDate(date) ? date : null
}

// CT (SMBC) and ことら (Mizuho) describe both credits and debits.
// Only call identify after validating the dedicated deposit column.
const transfer = /^(?:振り?込み?|フリコミ|CT|(?:ことら|コトラ)(?:送金)?)(?:入金)?(?:[ :]+|$)/
const normalize = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ')

function identify(row: string[], columns: StatementColumns) {
  const description = row[columns.description] || row[columns.transaction] || ''
  const type = normalize(row[columns.transaction] ?? '')
  const detail = normalize(description)
  const name = normalize(row[columns.sender] ?? '')
  const cash = [type, detail, name].some(value => /ATM|現金|カード(?:入金|預入|$)/i.test(value))
  const wallet = [type, detail, name].find(isWalletPayout)
  if (wallet) return { description: wallet, cash, sender: null }
  const candidate = name || (transfer.test(detail) ? detail
    : transfer.test(type) ? type.replace(transfer, '') || detail : '')
  const sender = candidate.replace(transfer, '').trim()
  // No automatic link for cash, account details, reference numbers or generic labels.
  const plausible = !cash && sender.length <= 80 && /\p{L}/u.test(sender)
    && !/[\d@<>:]|口座|残高|番号|振替|支店|名義|手数料|利息|預金|振込|フリコミ|入金|出金|給与|キユウヨ|賞与|キュウヨ|配当|受取人|送金|取消|返金|組戻|^(?:CT|ことら|コトラ)$/.test(sender)
  return { description, cash, sender: plausible ? sender : null }
}

export function statementDeposits(rows: string[][], columns: StatementColumns) {
  const deposits: StatementDeposit[] = []
  let invalid = 0
  let skipped = 0
  const used = Object.values(columns).filter(i => i !== -1)
  if (!(columns.date >= 0 && columns.deposit >= 0) || new Set(used).size !== used.length) {
    return { deposits, invalid: rows.length, skipped }
  }
  for (const row of rows) {
    if (used.some(i => !Number.isInteger(i) || i < 0 || i >= row.length)) { invalid++; continue }
    const credit = row[columns.deposit].trim()
    const amount = credit ? parseYen(credit, 0) : 0
    if (amount === 0) { skipped++; continue }
    const debit = row[columns.withdrawal]?.trim()
    const date = statementDate(row[columns.date].trim())
    if (!date || !amount || (debit && parseYen(debit, 0) !== 0)) { invalid++; continue }
    deposits.push({ date, amount, ...identify(row, columns) })
  }
  return { deposits, invalid, skipped }
}
