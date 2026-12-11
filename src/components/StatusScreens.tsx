import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassCard } from '@/components/liquid-glass/glass-card'

import { IconGoogle } from './Icons'

export function SetupScreen({ onStartDemo }: { onStartDemo: () => void }) {
  return (
    <main id="screen-setup" className="screen">
      <span className="status-badge">
        <span className="dot" />
        設定待ち：Firebase接続設定が未入力です
      </span>
      <h1 className="app-h1">2人の支出管理（共有版）</h1>
      <p className="sub">
        このページは、わたるとゆなが二人のスマホで同じデータを見て編集できる共有版です。データの保存と同期には Firebase（Googleの無料サービス）を使います。接続設定が入るまではデータは保存されません。設定の前に、画面の見た目だけ先に確認することもできます。
      </p>

      <div className="budget-stage">
        <div className="budget-aura" aria-hidden="true" />
        <GlassCard className="p-6">
          <h2 className="app-h2">まず画面を確認する</h2>
          <p className="sub">
            サンプルデータ入りのデモモードで、支出の記録・予定・分析・予算まわりの画面をそのまま触れます。デモ中の入力は保存されず、ページを閉じると消えます。
          </p>
          <GlassButton id="btn-demo-setup" material="tinted" size="lg" className="glass-primary w-full" onClick={onStartDemo}>
            デモモードで画面を確認する
          </GlassButton>
        </GlassCard>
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
              <b>Firestoreのルールで二人のアカウントだけに制限する</b>
              <span>Firestoreの「ルール」タブに下の例を貼り、メールアドレスを二人のGoogleアカウントに書き換えます。</span>
              <div className="codeblock">{`rules_version = '2';
service cloud.firestore {
  match /{document=**} {
    allow read, write: if request.auth != null
      && request.auth.token.email in [
        'わたるのメールアドレス',
        'ゆなのメールアドレス'
      ];
  }
}`}</div>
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
      <div className="login-wrap">
        <div className="budget-aura" aria-hidden="true" />
        <GlassCard className="p-7 text-center">
          <h1 className="app-h1" style={{ fontSize: 22 }}>
            2人の支出管理
          </h1>
          <p className="sub">
            二人の支出と予定を共有するページです。Googleアカウントでログインしてください。データはFirestoreに保存され、二人の端末でリアルタイムに同期されます。
          </p>
          <div className="mt-4 flex flex-col gap-3">
            <GlassButton
              id="btn-login"
              size="lg"
              material="tinted"
              icon={<IconGoogle />}
              iconPosition="start"
              className="w-full border border-black/15 bg-white text-[#1f1f1f]"
              onClick={onLogin}
            >
              Googleでログイン
            </GlassButton>
            {error && (
              <p className="err-text" id="login-error">
                {error}
              </p>
            )}
            <p className="small mt-2">アクセスできるのは、Firestoreのルールに登録した二人のアカウントだけです。</p>
            <GlassButton id="btn-demo-login" size="md" className="mx-auto" onClick={onStartDemo}>
              設定なしでデモ画面を見る
            </GlassButton>
          </div>
        </GlassCard>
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
        <div className="budget-aura" aria-hidden="true" />
        <GlassCard className="p-7 text-center">
          <h1 className="app-h1" id="load-status-title" style={{ fontSize: 20 }}>
            {title}
          </h1>
          <p className="sub" id="load-error-message" role="alert">
            {message}
          </p>
          <div className="mt-4 flex flex-col gap-3">
            <GlassButton id="btn-retry-load" material="tinted" size="lg" className="glass-primary w-full" onClick={onRetry}>
              もう一度読み込む
            </GlassButton>
            <GlassButton id="btn-switch-account" size="md" className="mx-auto" onClick={onSwitchAccount}>
              別のGoogleアカウントでログイン
            </GlassButton>
          </div>
        </GlassCard>
      </div>
    </main>
  )
}
