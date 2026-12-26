import { getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
} from 'firebase/auth'
import { getFirestore, type Firestore } from 'firebase/firestore'

import { createFirebaseBackend } from './backend'
import { FIREBASE_CONFIG, firebaseConfigured } from './firebase-config'
import type { AppBackend, AppUser } from './types'

export interface FirebaseService {
  isConfigured: () => boolean
  init: () => { ok: true } | { ok: false; message: string }
  onAuthStateChanged: (cb: (user: AppUser | null) => void) => () => void
  currentUser: () => AppUser | null
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
  createBackend: (options: {
    requireServerRead: () => boolean
    onServerReadConfirmed: () => void
  }) => AppBackend
}

export function createRealFirebaseService(): FirebaseService {
  let app: FirebaseApp | null = null
  let auth: Auth | null = null
  let db: Firestore | null = null

  const mapUser = (u: { uid: string; email?: string | null; displayName?: string | null } | null): AppUser | null =>
    u ? { uid: u.uid, email: u.email ?? null, displayName: u.displayName ?? null } : null

  return {
    isConfigured: () => firebaseConfigured(FIREBASE_CONFIG),
    init() {
      try {
        const existing = getApps()
        app = existing.length ? existing[0] : initializeApp(FIREBASE_CONFIG)
        auth = getAuth(app)
        db = getFirestore(app)
        getRedirectResult(auth).catch(() => {})
        return { ok: true }
      } catch {
        return { ok: false, message: 'Firebaseの初期化に失敗しました。設定値を確認してください。' }
      }
    },
    onAuthStateChanged(cb) {
      if (!auth) return () => {}
      return onAuthStateChanged(auth, (u) => cb(mapUser(u)))
    },
    currentUser() {
      return auth ? mapUser(auth.currentUser) : null
    },
    async signInWithGoogle() {
      if (!auth) {
        throw new Error('Firebase SDKを読み込めませんでした。通信環境を確認して再読み込みしてください。')
      }
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      try {
        await signInWithPopup(auth, provider)
      } catch (err) {
        const code = (err as { code?: string } | null)?.code
        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/cancelled-popup-request'
        ) {
          await signInWithRedirect(auth, provider)
          return
        }
        throw err
      }
    },
    async signOut() {
      if (auth) await signOut(auth)
    },
    createBackend(options) {
      if (!db || !auth?.currentUser) throw new Error('ログインが必要です。')
      return createFirebaseBackend(db, options, auth.currentUser.uid, () => auth?.currentUser?.uid)
    },
  }
}
