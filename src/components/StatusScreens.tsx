import { GlassCard } from '@/components/liquid-glass/glass-card'
import { SoftGlassButton } from '@/components/SoftGlass'

import { IconGoogle } from './Icons'

export function SetupScreen({ onStartDemo }: { onStartDemo: () => void }) {
  return (
    <main id="screen-setup" className="screen">
      <span className="status-badge">
        <span className="dot" />
        設定待ち：Firebase接続設定が未入力です
      </span>
      <h1 className="app-h1">ふたりの家計簿</h1>
      <p className="sub">
        ふたりの収支と予定を共有しながら、それぞれの個人記録も管理できます。保存と同期にはFirebaseへの接続が必要です。
      </p>

      <div className="card">
        <h2 className="app-h2">まず画面を確認する</h2>
        <p className="sub">
          サンプルデータ入りのデモモードで、ふたりと個人の収支・カレンダー・予定・分析・予算の画面をそのまま触れます。デモ中の入力は保存されず、ページを閉じると消えます。
        </p>
        <SoftGlassButton id="btn-demo-setup" material="tinted" size="lg" className="glass-primary w-full" onClick={onStartDemo}>
          デモモードで画面を確認する
        </SoftGlassButton>
      </div>

      <div className="card">
        <h2 className="app-h2">Firebase接続の手順</h2>
        <ol className="steps">
          <li>
            <span className="no">1</span>
            <div>
              <b>Firebaseプロジェクトを作る</b>
              <span>
                Firebaseコンソール（console.firebase.google.com）を開き、「プロジェクトを追加」から新規プロジェクトを作成します（無料のSparkプランで十分です）。
              </span>
            </div>
          </li>
          <li>
            <span className="no">2</span>
            <div>
              <b>Googleログインを有効にする</b>
              <span>
                左メニューの「Authentication」→「始める」→ ログイン方法で「Google」を有効にします。二人ともGoogleアカウントでログインして使います。
              </span>
            </div>
          </li>
          <li>
            <span className="no">3</span>
            <div>
              <b>Firestoreを作成する</b>
              <span>左メニューの「Firestore Database」→「データベースの作成」。リージョンは東京（asia-northeast1）がおすすめです。</span>
            </div>
          </li>
          <li>
            <span className="no">4</span>
            <div>
              <b>接続設定を貼り替える</b>
              <span>
                プロジェクト設定 →「マイアプリ」でウェブアプリ（&lt;/&gt;）を登録すると firebaseConfig が表示されます。
                <code>src/lib/firebase-config.ts</code> の <code>FIREBASE_CONFIG</code> に値を貼り替えてください。
              </span>
            </div>
          </li>
          <li>
            <span className="no">5</span>
            <div>
              <b>共有と個人のアクセス権を設定する</b>
              <span>リポジトリの firestore.rules の許可リストに2人のアカウントを設定し、本人限定のルールを検証してから公開してください。全データを2人に許可する設定では個人記録を保護できません。</span>
            </div>
          </li>
          <li>
            <span className="no">6</span>
            <div>
              <b>GitHub Pagesに公開する</b>
              <span>
                リポジトリの Settings → Pages で GitHub Actions 公開を有効にすると自動でビルド・公開されます。Firebase の Authentication → Settings → 承認済みドメインに公開先ドメインを追加してください。
              </span>
            </div>
          </li>
        </ol>
      </div>
      <p className="small">設定が終わったら、このページを再読み込みするとログイン画面に切り替わります。</p>
    </main>
  )
}

export function LoginScreen({
  error,
  onLogin,
  onStartDemo,
}: {
  error: string
  onLogin: () => void
  onStartDemo: () => void
}) {
  return (
    <main id="screen-login" className="screen">
      <div className="welcome">
        <img src="./icon-180.png" width="112" height="112" alt="" />
        <h1 className="app-h1">ふたりの家計簿</h1>
        <p>ふたりの家計簿と予定は一緒に。<br />自分だけの収支は個人の家計簿に。</p>
        <button type="button" id="btn-login" onClick={onLogin}>
          <IconGoogle />Googleでログイン
        </button>
        {error && <p className="err-text" id="login-error" role="alert">{error}</p>}
        <p className="small">登録済みの2人だけがログインできます。</p>
        <button type="button" id="btn-demo-login" onClick={onStartDemo}>デモを試す</button>
      </div>
    </main>
  )
}

export function LoadingScreen() {
  return (
    <main id="screen-loading" className="screen">
      <div className="loading-wrap">
        <p>データを読み込んでいます…</p>
      </div>
    </main>
  )
}

export function LoadErrorScreen({
  title,
  message,
  onRetry,
  onSwitchAccount,
}: {
  title: string
  message: string
  onRetry: () => void
  onSwitchAccount: () => void
}) {
  return (
    <main id="screen-load-error" className="screen">
      <div className="login-wrap">
        <GlassCard className="p-7 text-center">
          <h1 className="app-h1" id="load-status-title" style={{ fontSize: 20 }}>
            {title}
          </h1>
          <p className="sub" id="load-error-message" role="alert">
            {message}
          </p>
          <div className="mt-4 flex flex-col gap-3">
            <SoftGlassButton id="btn-retry-load" material="tinted" size="lg" className="glass-primary w-full" onClick={onRetry}>
              もう一度読み込む
            </SoftGlassButton>
            <SoftGlassButton id="btn-switch-account" size="md" className="mx-auto" onClick={onSwitchAccount}>
              別のGoogleアカウントでログイン
            </SoftGlassButton>
          </div>
        </GlassCard>
      </div>
    </main>
  )
}
