import {
  addDoc, collection, deleteDoc, doc, getDocFromServer, onSnapshot, runTransaction, setDoc, updateDoc,
  type Firestore, type Unsubscribe,
} from 'firebase/firestore'

import { planMove, type LedgerMove } from './entry-move'
import { uid } from './format'
import { applyRecurringChange } from './recurring'
import { saveRecurring } from './recurring-store'
import type { PersonalBackend, PersonalData, PersonalEntry, PersonalProfile, RawExpense } from './types'

export const PRIVATE_UNAVAILABLE = '本人限定の保存先を確認できません。個人の家計簿は開いていません。'

export function createPersonalBackend(db: Firestore, owner: string, currentUid: () => string | undefined): PersonalBackend {
  const root = doc(db, 'personalLedgers', owner)
  const profile = doc(root, 'settings', 'main')
  const entries = collection(root, 'entries')
  let activeSession: symbol | null = null
  let latestSession: symbol | null = null

  function assertOwner() {
    if (!activeSession || currentUid() !== owner) throw new Error(PRIVATE_UNAVAILABLE)
  }

  function sessionGuard() {
    const session = activeSession
    assertOwner()
    return () => {
      assertOwner()
      if (session !== activeSession) throw new Error(PRIVATE_UNAVAILABLE)
    }
  }

  return {
    start(onData, onError) {
      const session = Symbol()
      latestSession = session
      activeSession = null
      const unsub: Unsubscribe[] = []
      let closed = false
      let myProfile: PersonalProfile | undefined
      let myEntries: PersonalEntry[] | undefined
      const stop = () => {
        closed = true
        if (activeSession === session) activeSession = null
        for (const cancel of unsub.splice(0)) cancel()
      }
      const fail = (error: unknown) => {
        if (closed) return
        stop()
        onError(error)
      }
      const emit = () => {
        if (closed || latestSession !== session || !myProfile || !myEntries || currentUid() !== owner) return
        activeSession = session
        onData({ profile: myProfile, entries: myEntries })
      }

      // A legacy blanket allow would return a successful "not found" for this reserved path.
      // Fail closed on success, offline responses and every error except an explicit denial.
      async function subscribe() {
        try {
          await getDocFromServer(doc(db, 'personalLedgers', 'reserved-privacy-check', 'settings', 'main'))
          return fail(new Error(PRIVATE_UNAVAILABLE))
        } catch (error) {
          if ((error as { code?: string }).code !== 'permission-denied') return fail(error)
        }
        if (closed || currentUid() !== owner) return
        const options = { includeMetadataChanges: true }
        unsub.push(onSnapshot(profile, options, snapshot => {
          if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return
          myProfile = snapshot.data() ?? {}
          emit()
        }, fail))
        unsub.push(onSnapshot(entries, options, snapshot => {
          if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return
          myEntries = snapshot.docs.map(d => ({ ...d.data(), id: d.id } as PersonalEntry))
          emit()
        }, fail))
      }
      void subscribe().catch(fail)
      return stop
    },
    async saveMember(member) {
      assertOwner()
      await setDoc(profile, { member }, { merge: true })
    },
    async saveCategory(id, change) {
      assertOwner()
      await setDoc(profile, { expenseCategories: { [id]: change } }, { merge: true })
    },
    async changeRecurring(change) {
      return saveRecurring(profile, change, sessionGuard())
    },
    async moveEntry(move) {
      const check = sessionGuard()
      const shared = collection(db, 'expenses')
      const settings = doc(db, 'settings', 'main')
      const { previous, from, future } = move
      const source = future || previous.occurrence ? null : doc(from === 'shared' ? shared : entries, previous.id)
      // Generate a fresh ID so that old references and private labels cannot attach to another record.
      const target = doc(from === 'shared' ? entries : shared)
      return runTransaction(db, async tx => {
        check()
        const original = source && (await tx.get(source)).data()
        const sharedRules = future || (!source && from === 'shared') ? (await tx.get(settings)).data()?.recurring : undefined
        const personalRules = future || (!source && from === 'personal') ? (await tx.get(profile)).data()?.recurring : undefined
        check()
        const changes = planMove(move, original ? { ...original, id: previous.id } as RawExpense | PersonalEntry : undefined,
          sharedRules, personalRules)
        if (source) tx.delete(source)
        if (changes.sharedRules) tx.set(settings, { recurring: changes.sharedRules }, { mergeFields: ['recurring'] })
        if (changes.personalRules) tx.set(profile, { recurring: changes.personalRules }, { mergeFields: ['recurring'] })
        if (changes.sharedEntry) tx.set(target, changes.sharedEntry)
        if (changes.personalEntry) tx.set(target, changes.personalEntry)
      })
    },
    async addEntry(data) {
      assertOwner()
      await addDoc(entries, { ...data, ts: Date.now() })
    },
    async updateEntry(id, data) {
      assertOwner()
      await updateDoc(doc(entries, id), { ...data })
    },
    async deleteEntry(id) {
      assertOwner()
      await deleteDoc(doc(entries, id))
    },
  }
}

// Only an explicit move can change both ledgers.
export function createDemoPersonalBackend(
  entries: PersonalEntry[], move: (change: LedgerMove, data: PersonalData) => void | Promise<void>,
): PersonalBackend {
  const data: PersonalData = { entries, profile: {} }
  const listeners = new Set<(state: PersonalData) => void>()
  const emit = () => listeners.forEach(listener => listener(structuredClone(data)))
  return {
    start(listener) {
      listeners.add(listener)
      listener(structuredClone(data))
      return () => listeners.delete(listener)
    },
    async saveMember(member) {
      data.profile.member = member
      emit()
    },
    async saveCategory(id, change) {
      const categories = data.profile.expenseCategories ??= {}
      categories[id] = { ...categories[id], ...change }
      emit()
    },
    async changeRecurring(change) {
      data.profile.recurring = applyRecurringChange(data.profile.recurring, change)
      emit()
    },
    async moveEntry(change) {
      await move(change, data)
      emit()
    },
    async addEntry(entry) {
      data.entries.push({ ...entry, id: uid(), ts: Date.now() })
      emit()
    },
    async updateEntry(id, entry) {
      const row = data.entries.find(e => e.id === id)
      if (!row) throw { code: 'not-found' }
      Object.assign(row, entry)
      emit()
    },
    async deleteEntry(id) {
      data.entries = data.entries.filter(e => e.id !== id)
      emit()
    },
  }
}
