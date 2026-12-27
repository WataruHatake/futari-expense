import { useState } from 'react'
import type { JointAccount } from '@/lib/joint-account'
import type { DepositDraft, NoticeLinks } from '@/lib/notice-links'

interface Props {
  account: JointAccount
  links: NoticeLinks
  today: string
  onRead: (draft: DepositDraft) => void
  onBack: () => void
}

export function TransferNoticeInput({ account, links, today, onRead, onBack }: Props) {
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  async function read(text: string) {
    if (reading || !text.trim()) return
    setReading(true)
    setError('')
    try {
      const notice = await links.parse(text)
      if (!notice) return setError('通知を読み取れませんでした。入金日と振込依頼人名を含む明細部分を1件だけ貼り付けてください。')
      if (notice.entryId && account.entries[notice.entryId]) return setError('この通知はすでに記録されています。')
      if (notice.date < account.config.date || notice.date > today) return setError('記録開始日から今日までの入金を選んでください。')
      onRead(notice)
    } catch { setError('通知を読み取れませんでした。手入力で記録してください。') }
    finally { setReading(false) }
  }
  return (
    <div className="field">
      <p className="sub">あおぞら銀行の振込入金メールから、入金日と振込依頼人名の行を貼り付けてください。金額は明細を確認して次の画面で入力します。</p>
      <textarea aria-label="振込入金通知" rows={3} value="" disabled={reading}
        placeholder="入金日：2026/12/01&#10;入金口座取扱店：サンプル支店&#10;振込依頼人名：サンプル ワタル"
        spellCheck={false} autoCorrect="off" autoComplete="off" onChange={e => void read(e.target.value)} />
      <p className="small">本文はこの端末で読み取り、保存しません。口座番号は不要です。</p>
      {links.demo && <div className="notice-actions"><button type="button" className="text-action" disabled={reading}
        onClick={() => void read('入金日：' + today + '\n入金口座取扱店：サンプル支店\n振込依頼人名：サンプル ワタル')}>
        金額なしの例
      </button><button type="button" className="text-action" disabled={reading}
        onClick={() => void read('入金日：' + today + '\n金額：12,000円\n内容：振込　サンプル ワタル\n配信番号：1111111-2222')}>
        金額ありの例
      </button></div>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <button type="button" className="dialog-action dialog-action-quiet w-full mt-2" disabled={reading} onClick={onBack}>手入力に戻る</button>
    </div>
  )
}
