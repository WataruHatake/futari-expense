import type { PersonId } from './types'
import { isWalletPayout, parseTransferNotice, senderKey } from './transfer-notice'

type Links = Partial<Record<PersonId, string>>
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export interface DepositDraft {
  date: string
  amount: number | null
  sender: string
  person: PersonId | null
  fingerprint: string | null
  entryId: string | null
}

export type NoticeLinks = ReturnType<typeof createNoticeLinks>

async function fingerprint(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('')
}

// Keep a single normalized sender fingerprint per member on this device.
// Never send sender names, account numbers, delivery numbers or message text to the ledger.
export function createNoticeLinks(uid: string | null, storage: StorageLike | null) {
  const key = uid ? 'futari-expense.senders.v1.' + uid : null
  let session: Links = {}
  function read(): Links {
    if (!storage || !key) return session
    try {
      const values = JSON.parse(storage.getItem(key) ?? '{}')
      return { wataru: values.wataru, yuna: values.yuna }
    } catch { return session }
  }

  async function matchSender(sender: string) {
    const hash = await fingerprint((uid ?? 'demo') + ':' + senderKey(sender))
    const links = read()
    const first = links.wataru === hash
    const second = links.yuna === hash
    const person: PersonId | null = first === second ? null : first ? 'wataru' : 'yuna'
    return { fingerprint: hash, person }
  }

  return {
    demo: !uid,
    matchSender,
    hasLinks() { const links = read(); return !!(links.wataru || links.yuna) },
    save(hash: string | null, person: PersonId | null) {
      const links: Links = hash ? read() : {}
      if (links.wataru === hash) delete links.wataru
      if (links.yuna === hash) delete links.yuna
      if (person && hash) links[person] = hash
      session = links
      if (!key) return true
      if (!storage) return false
      try {
        storage.setItem(key, JSON.stringify(links))
        return true
      } catch { return false }
    },
    async parse(text: string): Promise<DepositDraft | null> {
      const notice = parseTransferNotice(text)
      if (!notice) return null
      const { sender, date, amount, reference } = notice
      return {
        sender, date, amount,
        ...(isWalletPayout(sender) ? { fingerprint: null, person: null } : await matchSender(sender)),
        // Both members derive the same ID. A duplicate write conflicts inside the transaction.
        entryId: reference ? 'notice_' + await fingerprint(date + ':' + reference) : null,
      }
    },
  }
}
