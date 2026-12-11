/* =====================================================================
   Firebase接続設定（ここ1か所だけを書き換える）
   Firebaseコンソール → プロジェクト設定 → マイアプリ（ウェブアプリ）の
   firebaseConfig をそのまま貼ってください。未入力のあいだは
   「設定待ち」画面が表示されます。
===================================================================== */
export interface FirebaseConfig {
  apiKey: string
  authDomain: string
  projectId: string
  storageBucket: string
  messagingSenderId: string
  appId: string
}

export const FIREBASE_CONFIG: FirebaseConfig = {
  apiKey: 'AIzaSyDGo36Zc-zQYe3ioC2kUH4bcH6K76fYQsg',
  authDomain: 'futari-expense.firebaseapp.com',
  projectId: 'futari-expense',
  storageBucket: 'futari-expense.firebasestorage.app',
  messagingSenderId: '364923151206',
  appId: '1:364923151206:web:47afe9315064cb773c5ea7',
}

export function firebaseConfigured(config: Partial<FirebaseConfig> = FIREBASE_CONFIG): boolean {
  return !!(config.apiKey && config.projectId && config.appId && !config.apiKey.startsWith('YOUR_'))
}
