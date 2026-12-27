import { pad, parseYen } from './format'
import { validDate } from './recurring'

export interface TransferNotice {
  date: string
  amount: number | null
  sender: string
  reference: string | null
}

export function senderKey(sender: string): string {
  return sender.normalize('NFKC').replace(/\s/g, '').toUpperCase()
    .replace(/[ぁ-ゖゝゞ]/g, kana => String.fromCharCode(kana.charCodeAt(0) + 0x60))
}

// A wallet payout can include money from more than one person. The service
// label in a bank statement is not the person who paid into the wallet.
export function isWalletPayout(text: string): boolean {
  return /COIN(?:\+|PLUS)|コイン(?:\+|プラス)|AIRWALLET|エアウ[ォオ]レット|リクルートMUFG/.test(senderKey(text))
}

function noticeDate(raw: string): string | null {
  // Accept a weekday in parentheses and spacing around separators, not split digits.
  const value = raw.replace(/ *\( *[日月火水木金土](?:曜(?:日)?)? *\)$/, '').replace(/ *([年月日/-]) */g, '$1')
  const parts = /^(\d{4})年(\d{1,2})月(\d{1,2})日$/.exec(value)
    ?? /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(value)
    ?? /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value)
  if (!parts) return null
  const date = parts[1] + '-' + pad(Number(parts[2])) + '-' + pad(Number(parts[3]))
  return validDate(date) ? date : null
}

const outbound = /(?:振り?込み?|送金)(?:先|予約|(?:依頼|手続き?)?(?:の|を|が)?(?:受付|受け付け|完了))/
const unrelated = /(?:^|[^入])出金|引き?落|取り?消|組み?戻|返金|返却|不成立|失敗|キャンセル|合計|総額|明細一覧|入金予定/
const field = /^(入金口座取扱店|(?:振込)?入金日|振込金額|入金金額|入金額|金額|ご依頼人名|振込(?:ご?依頼)?人名?|内容)(?: *: *| +|$)(.*)$/

function noticeLine(raw: string) {
  return raw.trim().replace(/\s+/g, ' ').replace(/^[■●◆・] */, '')
    .replace(/^[【\[〈<] *([^】\]〉>]+?) *[】\]〉>] */, (_, label: string) => label.replace(/ /g, '') + ' ')
    .replace(/^[^:]+(?=:)/, label => label.replace(/ /g, ''))
    .replace(/^[おご](?=振込|入金|金額)/, '')
    .trim()
}

// Parse one incoming transfer only. Never infer the payer from the addressee,
// receiving account or another line containing a number.
export function parseTransferNotice(text: string): TransferNotice | null {
  const normalized = text.normalize('NFKC')
  if (outbound.test(normalized) || unrelated.test(normalized) || (normalized.match(/振込入金のお知らせ/g)?.length ?? 0) > 1) return null

  let date: string | null = null
  let amount: number | null = null
  let sender: string | null = null
  let reference: string | null = null
  let incomingTransfer = false
  const lines = normalized.split(/[\r\n]+/).map(noticeLine).filter(Boolean)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.includes('配信番号')) {
      const ref = /(?:^|\()配信番号 *: *([A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)\)?$/.exec(line)
      if (reference || !ref || ref[1].length > 64 || line.indexOf('配信番号') !== line.lastIndexOf('配信番号')) return null
      reference = ref[1]
      continue
    }
    const match = field.exec(line)
    if (!match) {
      // A bare price or an unrecognized amount line is not a valid omitted amount.
      if (/^(?:[¥+\-]?[\d,.]+ *円|(?:振込|入金)?金額|入金額)/.test(line)) return null
      continue
    }
    const [, label, inline] = match
    if (label === '入金口座取扱店') continue
    if (!inline && lines[i + 1] === ':') i++
    const value = inline || lines[++i]?.replace(/^: */, '')
    if (!value || (!inline && field.test(value))) return null
    if (label.endsWith('日')) {
      if (date) return null
      if (label === '振込入金日') incomingTransfer = true
      date = noticeDate(value)
      if (!date) return null
    } else if (label.endsWith('額')) {
      if (amount) return null
      amount = parseYen(value.replace(/ +円$/, '円'), 1)
      if (!amount) return null
    } else {
      // SMBC places the transfer name after 振込 in the 内容 row.
      if (sender) return null
      if (label.startsWith('振込')) incomingTransfer = true
      sender = label === '内容' ? /^振込 (.+)$/.exec(value)?.[1] ?? '' : value
      if (sender.length > 80 || !/\p{L}/u.test(sender) || /口座|受取人|名義|残高|支店|番号|ください|[。:@<>]/.test(sender)) return null
    }
  }
  // Aozora's incoming transfer notice names the remitter but may omit the amount.
  // Missing amounts require manual confirmation. A malformed amount was rejected above.
  return date && sender && (amount !== null || incomingTransfer) ? { date, amount, sender, reference } : null
}
