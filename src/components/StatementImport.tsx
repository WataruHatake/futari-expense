import { useRef, useState } from 'react'

import { payerName } from '@/lib/constants'
import { amountInYen, uid } from '@/lib/format'
import { depositCounts, type AccountChange, type ImportedDeposit, type JointAccount } from '@/lib/joint-account'
import type { NoticeLinks } from '@/lib/notice-links'
import { decodeStatement, readStatement, statementDeposits, type StatementColumns, type StatementDeposit } from '@/lib/statement-csv'

interface Props {
  account: JointAccount
  links: NoticeLinks
  today: string
  busy: boolean
  status: { text: string; kind: '' | 'pending' | 'error' }
  onBack: () => void
  onClearStatus: () => void
  onSubmit: (change: AccountChange, afterSave?: () => boolean) => void
}

const labels = {
  date: '日付', deposit: '入金額', withdrawal: '出金額', transaction: '取引区分', description: '摘要', sender: '振込・送金人名',
}
type Sheet = ReturnType<typeof readStatement>
type Choice = '' | 'skip' | ImportedDeposit['kind']
interface Row extends StatementDeposit {
  id: string
  hash?: string
  matches: number
  repeated: boolean
  choice: Choice
}
interface Review {
  rows: Row[]
  invalid: number
  skipped: number
  outside: number
}

function ColumnPicker({ sheet, update }: { sheet: Sheet; update: (columns: StatementColumns) => void }) {
  return (
    <>
      <p className="sub">入金額には、入金だけが載る列を選んでください。残高や入出金が混ざった列は使えません。</p>
      <div className="statement-fields">
        {(Object.keys(labels) as (keyof StatementColumns)[]).map(key => (
          <div className="field" key={key}>
            <label htmlFor={'csv-' + key}>{labels[key]}{(key === 'date' || key === 'deposit') && '（必須）'}</label>
            <select id={'csv-' + key} value={sheet.columns[key]}
              onChange={e => update({ ...sheet.columns, [key]: Number(e.target.value) })}>
              <option value={-1}>指定なし</option>
              {sheet.headers.map((name, index) => <option key={index} value={index}>{name}</option>)}
            </select>
          </div>
        ))}
      </div>
      {sheet.rows[0] && <details className="statement-example">
        <summary>先頭の行を確認</summary>
        {sheet.headers.map((name, index) => <p key={index}>{name}　{sheet.rows[0][index] || '―'}</p>)}
      </details>}
    </>
  )
}

function sample(today: string) {
  return [
    '番号,日付,取引,お引出金額,お預入金額,摘要',
    '1,' + today + ',振込,,"12,000",サンプル ワタル',
    '2,' + today + ',振込,,"8,000",サンプル ユナ',
    '3,' + today + ',入金,,"5,000",ATM',
    '4,' + today + ',出金,"1,000",,ATM',
  ].join('\n')
}

export function StatementImport({ account, links, today, busy, status, onBack, onClearStatus, onSubmit }: Props) {
  const file = useRef<HTMLInputElement>(null)
  const [sheet, setSheet] = useState<Sheet>()
  const [review, setReview] = useState<Review>()
  const [remember, setRemember] = useState(false)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const disabled = reading || busy

  async function load(input: File | string) {
    setError('')
    setReading(true)
    try {
      const data = readStatement(typeof input === 'string' ? input : decodeStatement(await input.arrayBuffer()))
      if (!data.rows.length) return setError('ファイルに明細がありません。')
      setSheet(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ファイルを読み取れませんでした。')
    } finally { setReading(false) }
  }

  async function preview() {
    if (!sheet || disabled) return
    const { columns } = sheet
    const used = Object.values(columns).filter(value => value >= 0)
    if (columns.date < 0 || columns.deposit < 0) return setError('日付と入金額を選んでください。')
    if (new Set(used).size !== used.length) return setError('同じ列が複数の項目に指定されています。')
    setReading(true)
    setError('')
    try {
      const { deposits, invalid, skipped } = statementDeposits(sheet.rows, columns)
      const count = depositCounts(account)
      const seen = new Set<string>()
      const rows: Row[] = []
      for (const row of deposits) {
        if (row.date < account.config.date || row.date > today) continue
        const match = row.sender && !row.cash ? await links.matchSender(row.sender) : null
        const matches = count(row.date, row.amount)
        const key = [row.date, row.amount, match?.fingerprint || ''].join('/')
        const repeated = seen.has(key)
        seen.add(key)
        rows.push({ ...row, id: 'csv_' + uid(), matches, repeated, hash: match?.fingerprint,
          choice: matches || repeated ? 'skip' : match?.person ?? '' })
      }
      setRemember(false)
      setReview({ rows, invalid, skipped, outside: deposits.length - rows.length })
    } catch { setError('明細を確認できませんでした。列の選択やファイルを確認してください。') }
    finally { setReading(false) }
  }

  function choose(row: Row, choice: Choice) {
    if (!review) return
    setReview({ ...review, rows: review.rows.map(item => {
      const same = row.hash && row.hash === item.hash && !item.choice && (choice === 'wataru' || choice === 'yuna')
      return item.id === row.id || same ? { ...item, choice } : item
    }) })
  }

  const next: ImportedDeposit[] = []
  const senders = { wataru: new Set<string>(), yuna: new Set<string>() }
  let total = 0n
  for (const { id, date, amount, matches, choice, hash } of review?.rows ?? []) {
    if (!choice || choice === 'skip') continue
    next.push({ id, date, amount, matches, kind: choice })
    total += BigInt(amount)
    if (hash && choice !== 'other') senders[choice].add(hash)
  }
  const unassigned = review?.rows.filter(row => !row.choice).length ?? 0
  const hashes = [...senders.wataru, ...senders.yuna]
  const canLearn = hashes.length > 0 && new Set(hashes).size === hashes.length &&
    senders.wataru.size <= 1 && senders.yuna.size <= 1

  function saveLinks() {
    let saved = true
    for (const person of ['wataru', 'yuna'] as const) {
      for (const hash of senders[person]) if (!links.save(hash, person)) saved = false
    }
    return saved
  }

  function back() {
    setError('')
    onClearStatus()
    if (review) setReview(undefined)
    else if (sheet) setSheet(undefined)
    else onBack()
  }

  return (
    <>
      <div key={review ? 'review' : sheet ? 'columns' : 'file'} className="min-h-0 flex-1 overflow-y-auto px-0.5 py-0.5" id="sheet">
        {!sheet ? (
          <div className="statement-source">
            <p className="sub">貯金口座の入出金明細CSVを選んでください。ことら送金は、入金の摘要に「CT」や「ことら」と送金人名があれば名前を読み取れます。</p>
            <p className="small">あおぞら銀行の明細はPCサイトの「普通預金」→「入出金明細ダウンロード」から取得できます。</p>
            <input type="file" hidden ref={file} accept=".csv,.tsv,text/csv,text/tab-separated-values" aria-label="明細CSV"
              onChange={e => {
                const selected = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (selected) void load(selected)
              }} />
            <button type="button" className="dialog-action dialog-action-primary w-full" disabled={disabled}
              onClick={() => file.current?.click()}>ファイルを選択</button>
            {links.demo && <button type="button" className="text-action" disabled={disabled} onClick={() => void load(sample(today))}>サンプル明細で試す</button>}
            <p className="small">この端末で読み取り、確認した入金の日付、金額、選んだ人だけを共有します。引き出しは別途、手入力で記録してください。</p>
          </div>
        ) : !review ? (
          <ColumnPicker sheet={sheet} update={columns => { setError(''); setSheet({ ...sheet, columns }) }} />
        ) : (
          <>
            <p className="sub">入金 {review.rows.length}件 ・ 出金等 {review.skipped}件 ・ 期間外 {review.outside}件</p>
            {review.invalid > 0 && <p className="form-error" role="alert">読み取れない{review.invalid}件は除外しました。列と明細を確認してください。</p>}
            {!review.rows.length ? <p>記録開始日から今日までの入金が見つかりません。</p> :
              <p className="small">同じ名義の未選択分はまとめて選べます。ATMやCOIN+からの入金は誰のお金か確認して選んでください。</p>}
            {review.rows.map((row, i) => (
              <div className="statement-deposit field" key={row.id}>
                <div className="account-line"><span>{row.date.replaceAll('-', '/')}</span><b>{amountInYen(row.amount)}</b></div>
                <div className="small">{row.cash ? 'ATM・現金' : row.sender || row.description || '名義なし'}</div>
                {(row.matches > 0 || row.repeated) && <p className="statement-warning">
                  {row.matches ? '同日・同額の記録が' + row.matches + '件あります。' : 'このファイル内に似た入金があります。'}別の入金だけ選んでください。
                </p>}
                <select aria-label={(i + 1) + '件目の入金者'} disabled={disabled} value={row.choice}
                  onChange={e => choose(row, e.target.value as Choice)}>
                  <option value="">入金した人を選択</option>
                  <option value="wataru">{payerName('wataru')}</option>
                  <option value="yuna">{payerName('yuna')}</option>
                  <option value="other">その他の入金</option>
                  <option value="skip">取り込まない</option>
                </select>
              </div>
            ))}
            {canLearn && <label className="notice-option">
              <input type="checkbox" checked={remember} disabled={disabled} onChange={e => setRemember(e.target.checked)} />
              次回も同じ名義で自動選択{links.demo ? '（デモ中のみ）' : '（この端末のみ）'}
            </label>}
          </>
        )}
      </div>
      <div className="entry-footer">
        {review && <div className="account-line statement-total" aria-live="polite">
          <span>選択 {next.length}件{unassigned > 0 && ' ・ 未選択 ' + unassigned + '件'}</span>
          <b>{total.toLocaleString('ja-JP')}円</b>
        </div>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {review && status.text && <p className={'form-error' + (busy ? ' write-pending' : '')} role="status">{status.text}</p>}
        <div className={sheet ? 'entry-actions' : ''}>
          <button type="button" className="dialog-action dialog-action-quiet w-full" disabled={disabled} onClick={back}>{sheet ? '戻る' : '手入力に戻る'}</button>
          {sheet && <button type="button" className="dialog-action dialog-action-primary"
            disabled={disabled || (!!review && (next.length === 0 || !!unassigned))}
            onClick={() => review ? onSubmit({ type: 'deposits', next }, remember && canLearn ? saveLinks : undefined) : void preview()}>
            {reading ? '確認中…' : review ? next.length + '件を記録' : '入金を確認'}
          </button>}
        </div>
      </div>
    </>
  )
}
