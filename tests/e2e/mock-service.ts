import type { FirebaseService } from '../../src/lib/firebase-service'
import type { AppBackend, AppUser, RawAppData } from '../../src/lib/types'
import { E2E_DATA, E2E_USER } from './data'

/**
 * E2E-only replacement selected by vite.e2e.config.ts. It imports no Firebase
 * runtime and all writes stay in this page's memory; a reload resets the data.
 */
export function createRealFirebaseService(): FirebaseService {
  const data: RawAppData = structuredClone(E2E_DATA)
  let user: AppUser | null = { ...E2E_USER }
  let sequence = 0
  const authListeners = new Set<(user: AppUser | null) => void>()
  const listeners = new Set<(data: RawAppData) => void>()
  const emit = () => {
    for (const listener of listeners) listener(structuredClone(data))
  }

  return {
    isConfigured: () => true,
    init() {
      document.documentElement.dataset.e2eBackend = 'memory'
      return { ok: true }
    },
    currentUser: () => user,
    onAuthStateChanged(listener) {
      authListeners.add(listener)
      queueMicrotask(() => { if (authListeners.has(listener)) listener(user) })
      return () => { authListeners.delete(listener) }
    },
    async signInWithGoogle() {
      user = { ...E2E_USER }
      for (const listener of authListeners) listener(user)
    },
    async signOut() {
      user = null
      for (const listener of authListeners) listener(null)
    },
    createBackend({ onServerReadConfirmed }): AppBackend {
      return {
        start(onData) {
          const listener = (value: RawAppData) => {
            onServerReadConfirmed()
            onData(value)
          }
          listeners.add(listener)
          queueMicrotask(() => { if (listeners.has(listener)) listener(structuredClone(data)) })
          return () => { listeners.delete(listener) }
        },
        async addExpense(value) {
          data.expenses.push({ ...value, id: `e2e-expense-${++sequence}`, ts: Date.now() })
          emit()
        },
        async updateExpense(id, value) {
          const existing = data.expenses.findIndex((record) => record.id === id)
          if (existing < 0) throw new Error(`Unknown fixture expense: ${id}`)
          data.expenses[existing] = { ...value, id, ts: data.expenses[existing].ts }
          emit()
        },
        async deleteExpense(id) {
          data.expenses = data.expenses.filter((record) => record.id !== id)
          emit()
        },
        async addPlan(value) {
          data.plans.push({ ...value, id: `e2e-plan-${++sequence}` })
          emit()
        },
        async updatePlan(id, value) {
          const existing = data.plans.findIndex((record) => record.id === id)
          if (existing < 0) throw new Error(`Unknown fixture plan: ${id}`)
          data.plans[existing] = { ...value, id }
          emit()
        },
        async deletePlan(id) {
          data.plans = data.plans.filter((record) => record.id !== id)
          emit()
        },
        async saveSettings(month, policy) {
          data.settings.budgetHistory = { ...data.settings.budgetHistory, [month]: structuredClone(policy) }
          emit()
        },
      }
    },
  }
}
