import { act } from '@testing-library/react'

import { moveInMemory } from '@/lib/entry-move'
import type { FirebaseService } from '@/lib/firebase-service'
import { applyAccountChange } from '@/lib/joint-account'
import { createDemoPersonalBackend } from '@/lib/personal-backend'
import { applyRecurringChange } from '@/lib/recurring'
import type {
  AppBackend,
  AppUser,
  BudgetPolicyInput,
  ExpenseWriteInput,
  Plan,
  PlanWriteInput,
  RawAppData,
  RawExpense,
  SettingsDoc,
} from '@/lib/types'

export interface MockRecords {
  expenses?: Record<string, Omit<RawExpense, 'id'>>
  plans?: Record<string, Omit<Plan, 'id'>>
  settings?: { main?: SettingsDoc }
}

export interface PendingWriteHandle {
  release: () => void
  reject: (err?: { code?: string; message?: string }) => void
}

export function makeMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value))
    },
  }
}

export function installMatchMedia(initialDark = false) {
  let dark = initialDark
  const listeners = new Set<(e: MediaQueryListEvent) => void>()

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      get matches() {
        if (query === '(prefers-color-scheme: dark)') return dark
        if (query === '(prefers-reduced-motion: no-preference)') return true
        return false
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.delete(fn),
      addListener: (fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
      removeListener: (fn: (e: MediaQueryListEvent) => void) => listeners.delete(fn),
      dispatchEvent: () => true,
    }),
  })

  return {
    setDarkMode(next: boolean) {
      dark = next
      act(() => {
        for (const fn of listeners) fn({ matches: dark } as MediaQueryListEvent)
      })
    },
  }
}

export function createMockFirebaseService(options: {
  configured?: boolean
  user?: AppUser | null
  records?: MockRecords
  rejectInitialReads?: boolean
} = {}) {
  let currentUser: AppUser | null =
    options.user === undefined ? { uid: 'alpha', email: 'alpha@example.test' } : options.user
  let rejectInitialReads = !!options.rejectInitialReads
  let cachedSnapshots = false
  let failNext = false
  let holdNext: PendingWriteHandle | null = null
  let holdDeferred: {
    resolve: () => void
    reject: (err: unknown) => void
  } | null = null
  let seq = 1

  const records = {
    expenses: new Map<string, Record<string, unknown>>(
      Object.entries(options.records?.expenses ?? {}).map(([k, v]) => [k, { ...v }]),
    ),
    plans: new Map<string, Record<string, unknown>>(
      Object.entries(options.records?.plans ?? {}).map(([k, v]) => [k, { ...v }]),
    ),
    settings: new Map<string, SettingsDoc>(
      options.records?.settings?.main ? [['main', JSON.parse(JSON.stringify(options.records.settings.main))]] : [],
    ),
  }

  const writes: { name: 'expenses' | 'plans' | 'settings'; op: string; id?: string; payload?: unknown }[] = []
  const authListeners = new Set<(u: AppUser | null) => void>()
  const personalStores = new Map<string, ReturnType<typeof createDemoPersonalBackend>>()

  type SourceName = 'expenses' | 'plans' | 'settings'
  interface ActiveSubscription {
    requireServerRead: () => boolean
    onServerReadConfirmed: () => void
    onData: (data: RawAppData) => void
    onError?: (err: unknown, accessLost: boolean) => void
    latest: { expenses: RawExpense[] | null; plans: Plan[] | null; settings: SettingsDoc | null }
    active: boolean
    failed: boolean
  }
  const activeSubs = new Set<ActiveSubscription>()

  function readSource(name: SourceName): RawExpense[] | Plan[] | SettingsDoc {
    if (name === 'expenses') {
      return [...records.expenses.entries()].map(([id, v]) => ({ ...(JSON.parse(JSON.stringify(v)) as object), id }) as RawExpense)
    }
    if (name === 'plans') {
      return [...records.plans.entries()].map(([id, v]) => ({ ...(JSON.parse(JSON.stringify(v)) as object), id }) as Plan)
    }
    const main = records.settings.get('main')
    return main ? (JSON.parse(JSON.stringify(main)) as SettingsDoc) : {}
  }

  function deliverSource(sub: ActiveSubscription, name: SourceName) {
    if (!sub.active || sub.failed) return
    if (sub.requireServerRead() && cachedSnapshots) return
    if (name === 'expenses') sub.latest.expenses = readSource('expenses') as RawExpense[]
    if (name === 'plans') sub.latest.plans = readSource('plans') as Plan[]
    if (name === 'settings') sub.latest.settings = readSource('settings') as SettingsDoc
    if (sub.latest.expenses && sub.latest.plans && sub.latest.settings !== null) {
      sub.onServerReadConfirmed()
      sub.onData({
        expenses: sub.latest.expenses,
        plans: sub.latest.plans,
        settings: sub.latest.settings,
      })
    }
  }

  function notify(name: SourceName) {
    act(() => {
      for (const sub of [...activeSubs]) {
        deliverSource(sub, name)
      }
    })
  }

  function runWriteOp(name: SourceName, op: string, apply: () => void, id?: string, payload?: unknown) {
    writes.push({ name, op, id, payload })
    if (failNext) {
      failNext = false
      return Promise.reject({ code: 'permission-denied', message: 'denied' })
    }
    if (holdNext) {
      const deferred = holdDeferred!
      holdNext = null
      holdDeferred = null
      return new Promise<void>((resolve, reject) => {
        const origResolve = deferred.resolve
        const origReject = deferred.reject
        deferred.resolve = () => {
          try {
            apply()
          } catch (err) {
            reject(err)
            return
          }
          notify(name)
          origResolve()
          resolve()
        }
        deferred.reject = (err: unknown) => {
          origReject(err)
          reject(err)
        }
      })
    }
    try {
      apply()
    } catch (err) {
      return Promise.reject(err)
    }
    notify(name)
    return Promise.resolve()
  }

  const service: FirebaseService = {
    isConfigured: () => options.configured !== false,
    init: () => ({ ok: true }),
    onAuthStateChanged(cb) {
      authListeners.add(cb)
      queueMicrotask(() => {
        if (authListeners.has(cb)) cb(currentUser)
      })
      return () => {
        authListeners.delete(cb)
      }
    },
    currentUser: () => currentUser,
    async signInWithGoogle() {},
    async signOut() {
      currentUser = null
      for (const cb of [...authListeners]) cb(null)
    },
    createBackend({ requireServerRead, onServerReadConfirmed }): AppBackend {
      const uid = currentUser!.uid
      if (!personalStores.has(uid)) personalStores.set(uid, createDemoPersonalBackend([], (move, personal) => {
        const rules = !!move.future || (!!move.previous.occurrence && move.from === 'shared')
        return runWriteOp(rules ? 'settings' : 'expenses', 'move', () => {
          if (currentUser?.uid !== uid) throw new Error('アカウントが変更されました。')
          const shared = { expenses: readSource('expenses') as RawExpense[], settings: readSource('settings') as SettingsDoc, plans: [] }
          moveInMemory(move, shared, personal)
          if (rules) records.settings.set('main', shared.settings)
          else {
            records.expenses.clear()
            for (const { id, ...data } of shared.expenses) records.expenses.set(id, data)
          }
        }, move.previous.id)
      }))
      return {
        personal: personalStores.get(uid)!,
        start(onData, onError) {
          const sub: ActiveSubscription = {
            requireServerRead,
            onServerReadConfirmed,
            onData,
            onError,
            latest: { expenses: null, plans: null, settings: null },
            active: true,
            failed: false,
          }
          activeSubs.add(sub)
          queueMicrotask(() => {
            if (!sub.active) return
            if (rejectInitialReads) {
              sub.failed = true
              sub.active = false
              activeSubs.delete(sub)
              sub.onError?.({ code: 'permission-denied', message: 'denied' }, true)
              return
            }
            deliverSource(sub, 'expenses')
            deliverSource(sub, 'plans')
            deliverSource(sub, 'settings')
          })
          return () => {
            sub.active = false
            activeSubs.delete(sub)
          }
        },
        changeJointAccount(change) {
          return runWriteOp('settings', 'jointAccount', () => {
            if (currentUser?.uid !== uid) throw new Error('アカウントが変更されました。')
            const settings = records.settings.get('main') ?? {}
            const jointAccount = applyAccountChange(settings.jointAccount, change, '2026-12-06')
            records.settings.set('main', { ...settings, jointAccount })
          }, 'main', change)
        },
        changeRecurring(change) {
          return runWriteOp('settings', 'recurring', () => {
            const settings = records.settings.get('main') ?? {}
            records.settings.set('main', { ...settings, recurring: applyRecurringChange(settings.recurring, change) })
          }, 'main', change)
        },
        addExpense(e: ExpenseWriteInput) {
          const id = `exp-${seq++}`
          return runWriteOp('expenses', 'add', () => {
            records.expenses.set(id, { ...e, ts: Date.now() })
          }, id, e)
        },
        updateExpense(id: string, e: ExpenseWriteInput) {
          return runWriteOp('expenses', 'update', () => {
            if (!records.expenses.has(id)) throw { code: 'not-found' }
            const prev = records.expenses.get(id)!
            records.expenses.set(id, { ...prev, ...e })
          }, id, e)
        },
        deleteExpense(id: string) {
          return runWriteOp('expenses', 'delete', () => {
            records.expenses.delete(id)
          }, id)
        },
        addPlan(p: PlanWriteInput) {
          const id = `plan-${seq++}`
          return runWriteOp('plans', 'add', () => {
            records.plans.set(id, { ...p })
          }, id, p)
        },
        updatePlan(id: string, p: PlanWriteInput) {
          return runWriteOp('plans', 'update', () => {
            if (!records.plans.has(id)) throw { code: 'not-found' }
            records.plans.set(id, { ...p })
          }, id, p)
        },
        deletePlan(id: string) {
          return runWriteOp('plans', 'delete', () => {
            records.plans.delete(id)
          }, id)
        },
        saveCategory(id, change) {
          return runWriteOp('settings', 'category', () => {
            const existing = records.settings.get('main') ?? {}
            const recordsById = existing.expenseCategories ?? {}
            records.settings.set('main', {
              ...existing,
              expenseCategories: { ...recordsById, [id]: { ...recordsById[id], ...change } },
            })
          }, id, change)
        },
        saveSettings(month: string, policy: BudgetPolicyInput) {
          return runWriteOp('settings', 'save', () => {
            const existing = records.settings.get('main') ?? {}
            const nextHistory = { ...(existing.budgetHistory ?? {}), [month]: policy }
            records.settings.set('main', { ...existing, budgetHistory: nextHistory })
          }, month, policy)
        },
      }
    },
  }

  return {
    service,
    personalStores,
    records,
    writes,
    get rejectInitialReads() {
      return rejectInitialReads
    },
    set rejectInitialReads(v: boolean) {
      rejectInitialReads = v
    },
    get cachedSnapshots() {
      return cachedSnapshots
    },
    set cachedSnapshots(v: boolean) {
      cachedSnapshots = v
    },
    failNextWrite() {
      failNext = true
    },
    holdNextWrite(): PendingWriteHandle {
      const deferred = {
        resolve: () => {},
        reject: (_err: unknown) => {},
      }
      holdDeferred = deferred
      const handle: PendingWriteHandle = {
        release() {
          act(() => {
            deferred.resolve()
          })
        },
        reject(err = { code: 'permission-denied', message: 'denied' }) {
          act(() => {
            deferred.reject(err)
          })
        },
      }
      holdNext = handle
      return handle
    },
    notify,
    revokeReadPermission() {
      act(() => {
        for (const sub of [...activeSubs]) {
          sub.failed = true
          sub.active = false
          activeSubs.delete(sub)
          sub.onError?.({ code: 'permission-denied', message: 'revoked' }, true)
        }
      })
    },
    switchUser(next: AppUser | null) {
      currentUser = next
      act(() => {
        for (const cb of [...authListeners]) cb(next)
      })
    },
  }
}
