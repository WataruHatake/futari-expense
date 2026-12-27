import {
  addDoc, collection, deleteDoc, doc, getDocFromServer, onSnapshot, setDoc, updateDoc,
  type Firestore, type Unsubscribe,
} from 'firebase/firestore'

import { uid } from './format'
import { applyRecurringChange } from './recurring'
import { saveRecurring } from './recurring-store'
import type { PersonalBackend, PersonalData, PersonalEntry, PersonalProfile } from './types'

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
      const session = activeSession
      return saveRecurring(profile, change, () => {
        assertOwner()
        if (session !== activeSession) throw new Error(PRIVATE_UNAVAILABLE)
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

// The demo and test backends have no reference to the shared store or web storage.
export function createDemoPersonalBackend(entries: PersonalEntry[] = []): PersonalBackend {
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
