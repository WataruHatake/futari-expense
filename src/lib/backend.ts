import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
  type DocumentData,
  type Firestore,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore'

import { fmtDate, uid } from './format'
import { applyAccountChange, type AccountEntry } from './joint-account'
import { createDemoPersonalBackend, createPersonalBackend } from './personal-backend'
import { applyRecurringChange } from './recurring'
import { saveRecurring } from './recurring-store'
import type {
  AppBackend,
  BudgetPolicyInput,
  Expense,
  ExpenseWriteInput,
  Plan,
  PlanWriteInput,
  RawAppData,
  RawExpense,
  SettingsDoc,
} from './types'

export function normalizeExpenses(raw: readonly RawExpense[] | null | undefined): Expense[] {
  return (raw || []).map((e) => {
    if (typeof e.title === 'string') return { ...e, title: e.title, memo: e.memo == null ? '' : String(e.memo) }
    // Entries saved before the title field used the memo as their title.
    return { ...e, title: e.memo == null ? '' : String(e.memo), memo: '' }
  })
}

export function sortExpenses(expenses: readonly Expense[]): Expense[] {
  return [...expenses].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return (b.ts || 0) - (a.ts || 0)
  })
}

export function sortPlans(plans: readonly Plan[]): Plan[] {
  return [...plans].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    return String(a.time || '') < String(b.time || '') ? -1 : 1
  })
}

export function errorMessage(err: unknown, action: string): string {
  const e = err as { code?: string; message?: string } | null | undefined
  if (e?.code === 'permission-denied') return `${action} このアカウントにはアクセス権限がありません。`
  if (e?.code === 'unauthenticated') return `${action} Googleアカウントで再度ログインしてください。`
  if (e?.code === 'not-found') return `${action} この記録はすでに削除されています。`
  return action + (e?.message ? `（${e.message}）` : ' 通信環境を確認してください。')
}

export function sampleData(now: Date = new Date()): RawAppData {
  const d = (off: number, day: number) => fmtDate(new Date(now.getFullYear(), now.getMonth() + off, day))
  const rel = (days: number) => fmtDate(new Date(now.getTime() + days * 86400000))
  let seq = 0
  const ts = () => now.getTime() - seq++ * 60000
  const deposits: Record<string, AccountEntry> = {}
  for (let month = -5; month <= 0; month++) {
    const lastDay = month === 0 ? now.getDate() : 28
    deposits[uid()] = { date: d(month, Math.min(5, lastDay)), kind: 'wataru', amount: 30000, memo: '今月の積立' }
    deposits[uid()] = { date: d(month, Math.min(10, lastDay)), kind: 'yuna', amount: 20000, memo: '今月の積立' }
  }
  return {
    expenses: [
      { id: uid(), date: d(0, 2), category: 'groceries', amount: 1780, payer: 'wataru', memo: 'スーパー', ts: ts() },
      { id: uid(), date: d(0, 9), category: 'dining', amount: 2840, payer: 'wataru', memo: 'ランチ', ts: ts() },
      { id: uid(), date: d(0, 16), category: 'car', amount: 900, payer: 'wataru', memo: '駐車場', ts: ts() },
      { id: uid(), date: d(0, 16), category: 'cafe', amount: 1320, payer: 'wataru', memo: '駅前の喫茶店', ts: ts() },
      { id: uid(), date: d(0, 3), category: 'cafe', amount: 1240, payer: 'yuna', memo: 'カフェ', ts: ts() },
      {
        id: uid(),
        date: d(0, 4),
        category: 'transport',
        amount: 1680,
        payer: 'split',
        memo: '電車・バス',
        splitMode: 'percent',
        splitPctWataru: 60,
        ts: ts(),
      },
      { id: uid(), date: d(0, 10), category: 'refund', amount: 880, kind: 'income', payer: 'yuna', memo: 'チケットの返金', ts: ts() },
      { id: uid(), date: d(0, 5), category: 'play', amount: 5600, payer: 'wataru', memo: '映画', excludeFromRatio: true, ts: ts() },
      {
        id: uid(),
        date: d(-1, 9),
        category: 'food',
        amount: 12800,
        payer: 'split',
        memo: '外食（イタリアン）',
        splitMode: 'amount',
        splitAmtWataru: 8000,
        splitAmtYuna: 4800,
        ts: ts(),
      },
      { id: uid(), date: d(-1, 15), category: 'shopping', amount: 8980, payer: 'yuna', memo: '日用品まとめ買い', ts: ts() },
      { id: uid(), date: d(-1, 21), category: 'travel', amount: 32400, payer: 'wataru', memo: '日帰り旅行', ts: ts() },
      { id: uid(), date: d(-1, 25), category: 'food', amount: 7430, payer: 'yuna', memo: 'スーパー買い出し', ts: ts() },
    ],
    plans: [
      { id: uid(), date: rel(2), title: '映画を観に行く', who: 'both', time: '14:00', memo: '' },
      { id: uid(), date: rel(4), title: '仕事（遅番）', who: 'wataru', time: '', memo: '' },
      { id: uid(), date: rel(5), title: '友達とランチ', who: 'yuna', time: '12:30', memo: '' },
      { id: uid(), date: rel(9), title: '日帰りドライブ', who: 'both', time: '09:00', memo: 'レンタカー予約済み' },
    ],
    settings: {
      budget: 80000, leftoverMode: 'carry', startMonth: d(-1, 1).slice(0, 7),
      jointAccount: {
        config: { date: d(-5, 1), opening: 80000, goal: 1000000 },
        entries: {
          ...deposits,
          [uid()]: { date: d(-3, 25), kind: 'yuna', amount: 40000, memo: 'ボーナスから' },
          [uid()]: { date: d(-1, 20), kind: 'withdrawal', amount: 20000, memo: '旅行の予約金' },
        },
      },
    },
  }
}

export function createDemoBackend(now: Date = new Date()): AppBackend {
  const data = sampleData(now)
  const day = (date: number, monthsAgo = 0) => fmtDate(new Date(now.getFullYear(), now.getMonth() - monthsAgo, date))
  let handler: ((d: RawAppData) => void) | null = null
  const emit = () => {
    if (handler) handler(JSON.parse(JSON.stringify(data)) as RawAppData)
  }
  return {
    personal: createDemoPersonalBackend([
      { id: uid(), kind: 'income', date: day(25), amount: 245000, category: 'salary', title: '給与', memo: '' },
      { id: uid(), kind: 'expense', date: day(25), amount: 580, category: 'starbucks', title: '抹茶ラテ', memo: '' },
      { id: uid(), kind: 'expense', date: day(18), amount: 3600, category: 'gym', title: '月会費', memo: '' },
      { id: uid(), kind: 'expense', date: day(21), amount: 900, category: 'game', title: '追加コンテンツ', memo: '' },
      { id: uid(), kind: 'expense', date: day(12), amount: 1280, category: 'groceries', title: '週末の買い出し', memo: '' },
      // Include earlier months to try the savings and annual charts offline.
      ...[54500, 32300, 46400, 61500, 42200, 51900, 56300].flatMap((amount, index) => [
        { id: uid(), kind: 'income' as const, date: day(25, index + 1), amount: 201000, category: 'salary', title: '給与', memo: '' },
        { id: uid(), kind: 'expense' as const, date: day(27, index + 1), amount: 79000, category: 'rent', title: '家賃', memo: '' },
        { id: uid(), kind: 'expense' as const, date: day(11, index + 1), amount, category: 'groceries', title: '食費', memo: '' },
      ]),
      { id: uid(), kind: 'income', date: day(20, 5), amount: 285000, category: 'bonus', title: '賞与', memo: '' },
      { id: uid(), kind: 'expense', date: day(23, 3), amount: 142000, category: 'travel', title: '旅行', memo: '' },
    ]),
    start(onData) {
      handler = onData
      emit()
      return () => {
        handler = null
      }
    },
    async changeJointAccount(change) {
      data.settings.jointAccount = applyAccountChange(data.settings.jointAccount, change, fmtDate(now))
      emit()
    },
    async changeRecurring(change) {
      data.settings.recurring = applyRecurringChange(data.settings.recurring, change)
      emit()
    },
    addExpense(e: ExpenseWriteInput) {
      data.expenses.push({ ...e, id: uid(), ts: Date.now() })
      emit()
    },
    updateExpense(id: string, e: ExpenseWriteInput) {
      for (let i = 0; i < data.expenses.length; i++) {
        if (data.expenses[i].id === id) {
          data.expenses[i] = { ...e, id, ts: data.expenses[i].ts }
        }
      }
      emit()
    },
    deleteExpense(id: string) {
      data.expenses = data.expenses.filter((x) => x.id !== id)
      emit()
    },
    addPlan(p: PlanWriteInput) {
      data.plans.push({ ...p, id: uid() })
      emit()
    },
    updatePlan(id: string, p: PlanWriteInput) {
      for (let i = 0; i < data.plans.length; i++) {
        if (data.plans[i].id === id) {
          data.plans[i] = { ...p, id }
        }
      }
      emit()
    },
    deletePlan(id: string) {
      data.plans = data.plans.filter((x) => x.id !== id)
      emit()
    },
    saveCategory(id, change) {
      const records = data.settings.expenseCategories ??= {}
      records[id] = { ...records[id], ...change }
      emit()
    },
    saveSettings(month: string, policy: BudgetPolicyInput) {
      if (!data.settings.budgetHistory) data.settings.budgetHistory = {}
      data.settings.budgetHistory[month] = policy
      emit()
    },
  }
}

export function createFirebaseBackend(
  db: Firestore,
  options: { requireServerRead: () => boolean; onServerReadConfirmed: () => void },
  ownerUid: string,
  currentUid: () => string | undefined,
): AppBackend {
  const expCol = collection(db, 'expenses')
  const planCol = collection(db, 'plans')
  const setDocRef = doc(db, 'settings', 'main')

  function assertSession() {
    if (currentUid() !== ownerUid) throw new Error('アカウントが変更されました。')
  }

  function stripId<T>(snap: QueryDocumentSnapshot<DocumentData>): T {
    return { ...(snap.data() || {}), id: snap.id } as T
  }

  return {
    personal: createPersonalBackend(db, ownerUid, currentUid),
    start(onData, onError) {
      let active = true
      let failed = false
      const latest: { expenses: RawExpense[] | null; plans: Plan[] | null; settings: SettingsDoc | null } = {
        expenses: null,
        plans: null,
        settings: null,
      }
      const unsubs: Unsubscribe[] = []

      const teardown = () => {
        active = false
        for (const u of unsubs) {
          try {
            u()
          } catch {
            /* ignore */
          }
        }
        unsubs.length = 0
      }

      const handleErr = (err: unknown) => {
        if (!active) return
        const code = (err as { code?: string } | null)?.code
        const accessLost = code === 'permission-denied' || code === 'unauthenticated'
        if (failed && !accessLost) return
        failed = true
        if (accessLost) teardown()
        onError?.(err, accessLost)
      }

      const emitIfReady = () => {
        if (latest.expenses && latest.plans && latest.settings !== null) {
          options.onServerReadConfirmed()
          onData({ expenses: latest.expenses, plans: latest.plans, settings: latest.settings })
        }
      }

      const needServer = options.requireServerRead()

      const unsubExp = needServer
        ? onSnapshot(
            expCol,
            { includeMetadataChanges: true },
            (snap) => {
              if (!active || failed) return
              if (options.requireServerRead() && snap.metadata.fromCache) return
              latest.expenses = snap.docs.map((d) => stripId<RawExpense>(d))
              emitIfReady()
            },
            handleErr,
          )
        : onSnapshot(
            expCol,
            (snap) => {
              if (!active || failed) return
              latest.expenses = snap.docs.map((d) => stripId<RawExpense>(d))
              emitIfReady()
            },
            handleErr,
          )
      unsubs.push(unsubExp)

      const unsubPlan = needServer
        ? onSnapshot(
            planCol,
            { includeMetadataChanges: true },
            (snap) => {
              if (!active || failed) return
              if (options.requireServerRead() && snap.metadata.fromCache) return
              latest.plans = snap.docs.map((d) => stripId<Plan>(d))
              emitIfReady()
            },
            handleErr,
          )
        : onSnapshot(
            planCol,
            (snap) => {
              if (!active || failed) return
              latest.plans = snap.docs.map((d) => stripId<Plan>(d))
              emitIfReady()
            },
            handleErr,
          )
      unsubs.push(unsubPlan)

      const unsubSet = needServer
        ? onSnapshot(
            setDocRef,
            { includeMetadataChanges: true },
            (snap) => {
              if (!active || failed) return
              if (options.requireServerRead() && snap.metadata.fromCache) return
              latest.settings = snap.exists() ? (snap.data() as SettingsDoc) : {}
              emitIfReady()
            },
            handleErr,
          )
        : onSnapshot(
            setDocRef,
            (snap) => {
              if (!active || failed) return
              latest.settings = snap.exists() ? (snap.data() as SettingsDoc) : {}
              emitIfReady()
            },
            handleErr,
          )
      unsubs.push(unsubSet)

      return teardown
    },
    async changeJointAccount(change) {
      assertSession()
      return runTransaction(db, async tx => {
        assertSession()
        const snapshot = await tx.get(setDocRef)
        assertSession()
        const jointAccount = applyAccountChange(snapshot.data()?.jointAccount, change, fmtDate(new Date()))
        tx.set(setDocRef, { jointAccount }, { mergeFields: ['jointAccount'] })
      })
    },
    async changeRecurring(change) {
      return saveRecurring(setDocRef, change, assertSession)
    },
    addExpense(e) {
      return addDoc(expCol, { ...e, ts: Date.now() })
    },
    updateExpense(id, e) {
      return updateDoc(doc(db, 'expenses', id), { ...e })
    },
    deleteExpense(id) {
      return deleteDoc(doc(db, 'expenses', id))
    },
    addPlan(p) {
      return addDoc(planCol, { ...p })
    },
    updatePlan(id, p) {
      return updateDoc(doc(db, 'plans', id), { ...p })
    },
    deletePlan(id) {
      return deleteDoc(doc(db, 'plans', id))
    },
    saveCategory(id, change) {
      // One category at a time, without replacing another device's changes or the budget.
      return setDoc(setDocRef, { expenseCategories: { [id]: change } }, { merge: true })
    },
    saveSettings(month, policy) {
      // Update only this month's policy, preserving other months and the legacy baseline.
      return setDoc(setDocRef, { budgetHistory: { [month]: policy } }, { merge: true })
    },
  }
}
