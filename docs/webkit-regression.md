# Playwright WebKit 回帰テスト

## 対象と実行方法

Liquid Glass UI移行PR [#17](https://github.com/WataruHatake/futari-expense/pull/17)を取り込んだ
`bec560e8d7d890f458ab3884cc1641fc04c83ffb`を基準に追加したブラウザ回帰テストです。
既存のVitest（jsdom）23件は変更せず、`npm test`で引き続き実行できます。

Node.js 22以降で、リポジトリのルートから実行してください。

```sh
npm ci
npx playwright install webkit
npm test
npm run build
npm run test:e2e:webkit
```

LinuxではブラウザのOS依存ライブラリも必要です。インストール権限がある環境では
`npx playwright install --with-deps webkit`を使ってください。GitHub Actionsはこの方法です。
Macでは上記の`npx playwright install webkit`で開始できます。

```sh
# 320px・ライトだけを確認
npm run test:e2e:webkit -- --project=webkit-320-light

# ウィンドウを表示して確認（ディスプレイのある環境）
npm run test:e2e:webkit:headed -- --project=webkit-390-dark

# 実行後のレポート
npm run test:e2e:report
```

Playwrightは`1.66.0`に固定し、ブラウザもそのバージョンに対応するものを使用します。
ブラウザはSafari製品版そのものではありません。バージョン更新時はlockfileの更新と
`playwright install webkit`をセットで行ってください。

## 検証する画面・操作

| 観点 | 自動検証 |
| --- | --- |
| スマホ幅 | 320×568、375×667、390×844、414×896、430×932 CSS px。各幅をライト／ダークで実行 |
| カレンダー | 7列、横はみ出し、日付の重複なし、週・月をまたぐ連結帯、開始／終了端、単日予定より上の配置、重なる帯のレーン |
| 予定表示 | 長いタイトルの省略と詳細での全文保持、人物フィルター、メモの重複なし、祝日、下部の前月／次月ボタン |
| 斜めフリック | 実際のDOMへtouch型PointerEventを送信し、左右の月移動、短距離・縦移動・過度な斜め・多指・キャンセル・画面端・マウスの誤検出防止、直後の誤クリック抑止を確認 |
| 色設定 | OSライト／ダークへの追従、明示設定の優先、パレット変更、再読み込み後の保持 |
| ダイアログ | 支出／予定の開閉、背景の操作・フォーカス抑止、内部スクロール、入力検証、架空データの保存・再編集・削除確認、操作ボタンの到達性 |
| 下部ナビ | 全タブの切替、アイコン・ラベルが自分のタップ領域に収まること、追加ボタン、スクロール中の固定位置、最後の操作ボタンへの到達 |
| WebGL2非対応 | 起動前に`getContext('webgl2')`だけを`null`へ差し替え、アプリが能力判定を行ったこと、2D canvasの維持、CSS背景・ぼかし、予定・ナビ・ダイアログ操作を確認 |

ダイアログの確認はHTMLフォームとWebKitのレイアウトが対象です。
画面高を小さくしてもiOSのソフトウェアキーボードの検証にはなりません。

## 回帰テストで捕捉した修正

320px幅の予定編集ダイアログで、削除確認文の表示後に内部幅が40pxはみ出す状態を再現しました。
共有CSSの`.dialog-action-danger.armed`だけを変更し、確認文を折り返して必要な高さを確保します。
最小46pxの操作領域を維持し、通常時のボタンは変更しません。支出・予定の両方で、
削除確認後の横はみ出しと確認ボタンの到達性をテストしています。

## 本番Firebaseからの分離

アプリ本体の`src/main.tsx`・Reactコンポーネント・CSSを使用し、Firebase serviceのみを
専用の`vite.e2e.config.ts`でメモリ実装へ差し替えます。通常のVite設定、`npm run build`、
GitHub PagesデプロイにはE2Eモードを組み込みません。

- 本物の`firebase-service.ts`または`firebase-config.ts`がE2Eビルドへ入ると、ビルドを失敗させます。
- E2Eビルドは`.e2e-dist/`へ出力し、`127.0.0.1:4178`だけで配信します。既存サーバーを再利用しません。
- HTTP(S)はこの厳密なoriginだけを許可します。外部要求やWebSocket接続の試行は遮断し、テストも失敗させます。
- Service Workerを無効にし、CSPでも外部接続・フレーム・Workerを制限します。
- `webkit-test@example.test`と架空の支出・予定だけを使い、書き込みはそのページのメモリ内です。再読み込みでデータを初期化します。
- テストごとにブラウザcontextを分離します。日付は2026年12月12日12:00（日本時間）、localeは`ja-JP`、timezoneは`Asia/Tokyo`です。時刻固定でタイマーやアニメーションは停止しません。
- 外部フォントのstylesheetとpreconnectはE2Eビルドだけで除去し、システムフォントを使用します。

Firestoreの実際の永続化・認証・セキュリティルール・端末間同期は、このUI回帰テストの対象外です。

## 結果とCIの見方

### 今回の実行結果（2026年12月12日）

Linux（Debian 13.7）、Node.js 24.24.0、Playwright 1.66.0／WebKit 27.2で検証しました。
実行は日本時間10:36〜10:46、所要9分39秒です。

| 検証 | 結果 |
| --- | --- |
| 既存Vitest | 23件成功。既存テストファイルの変更なし |
| TypeScript・通常ビルド | `npm run build`成功 |
| Playwright WebKit | 12シナリオ×5幅×2モード＝120件成功。失敗・スキップ・flaky・再試行はすべて0 |
| 通常のWebGL2経路 | 110件すべてでWebGL2利用可、ガラス描画のready要素を確認 |
| WebGL2無効時の代替経路 | 10件すべてでWebGL2利用不可、ready要素0、CSS代替表示と操作を確認 |
| 外部通信・ブラウザ実行時エラー | 全120件の添付情報で、外部通信の試行0、実行時エラー0 |
| GitHub Actions | ワークフローを追加。GitHub上での実行は未確認 |
| iPhone実機 | 未実施。下記の実機チェックリストで別途確認が必要 |

最初の全体実行は2 workers・操作待ち7秒で119件成功、1件が予定追加ボタンの操作待ちで
タイムアウトしました。traceではダイアログの挿入後に描画更新の遅延がありましたが、
ホスト資源との因果関係までは確定していません。1 worker・操作待ち20秒へ変更し、
アサーションを維持したまま全120件を最初から実行し、すべて成功しました。
この結果を実機での応答性能の保証とは扱いません。

### 継続実行とレポート

`.github/workflows/webkit-regression.yml`はPRとmainへのpushで、既存Vitest・TypeScript／通常ビルド・
WebKitテストを順に実行します。デプロイ処理は含みません。再試行は0回とし、失敗を再試行成功で隠しません。
Node 24対応の公式Actions v7を使用します。アプリのテスト用Nodeは22で、Action自体の実行用Nodeとは別です。

WebKitの描画にホストの資源を割り当てるため、既定は1 workerです。操作待ちは20秒、
1ケースは60秒、全体は20分を上限とします。これらはテスト環境での待機上限であり、
アプリの体感応答速度の合格基準ではありません。CI側の30分上限より先にPlaywrightが終了し、
タイムアウト時もレポートを出力できるようにしています。

- `playwright-report/`：HTMLレポートと添付画像。
- `test-results/webkit-results.json`：機械可読の結果。
- `test-results/webkit/`：各テストのスクリーンショット、失敗時のtrace。
- 各テストの`browser-capabilities.json`：実際のブラウザバージョン、viewport、WebGL2可否、ガラス描画のready数、外部要求・実行時エラー。

CIは成功／失敗にかかわらずレポートを14日間保持します。
画像は目視レビュー用の証拠であり、自動承認した画像との差分を「見た目の正解」とは扱いません。
回帰判定は表示、位置、重なり、内容、操作結果のアサーションです。

`disableWebGL2:false`でも、ホストのGPUやブラウザの状態によってWebGL2を利用できないことがあります。
通常ケースの成功だけでGPU経路を検証済みと判断せず、capabilitiesの
`webgl2Available`と`glassReadyCount`を確認してください。

## iPhone実機で必要な確認

PlaywrightのWebKitはWebKit main由来のパッチ版で、iPhoneのSafari製品版・OS・GPUを完全に再現しません。
以下は実機確認として分けて扱います。Safariと、ホーム画面に追加して利用している場合はその起動状態の両方で確認してください。

| 実機項目 | 確認すること |
| --- | --- |
| 指での操作 | 斜めフリックの角度・速さ・長押し、縦スクロールとの競合、連続操作、多指、指を離した後の誤タップ |
| iOS固有ジェスチャー | 画面端の戻る操作、慣性スクロール、rubber-banding／overscroll、下端のホーム操作 |
| 可視領域 | Safariのアドレスバー／ツールバー伸縮、ホームインジケーター、実safe-area、縦横回転、`dvh`の変化 |
| 入力 | 日本語IME、ソフトウェアキーボード表示中のフォーム／保存ボタン、日付・時刻のネイティブpicker、入力終了後のスクロール位置 |
| ガラス表現 | 実GPUでの屈折・透明・ぼかし、文字の読みやすさ、テーマ切替後の再描画、スクロール／アニメーションの滑らかさ |
| 負荷と復帰 | バックグラウンドからの復帰、低電力モード、長時間操作、WebGL context loss、発熱・電池消費 |
| フォント・アクセシビリティ | 本番の日本語Webフォント読込後、文字サイズ・拡大、VoiceOver、視差効果を減らす／透明度を下げる設定 |
| ホーム画面からの起動 | 追加して利用している場合の表示・再読み込み・キャッシュ。現コードはService Workerを登録していないため、SWのキャッシュ更新テストはありません。今後導入する場合は別検証が必要 |

実機でも架空データだけを使用する場合は、**通常の`npm run dev`ではなくE2Eビルド**を配信します。
同じLAN内のMacで次を実行し、表示されたMacのLAN IPへiPhoneから接続してください。
接続するWi-Fiとファイアウォールを確認し、確認後はサーバーを停止してください。

```sh
npm run build:e2e
npm run preview:e2e -- --host 0.0.0.0
```

LAN上の実機ではPlaywrightの時刻固定も動作しません。アプリ内の表示月を2026年12月に合わせると架空の予定を確認できます。

この方法でもFirebase serviceはメモリ実装です。ただしPlaywrightの通信遮断機能は動作しないため、
専用E2Eビルドと配信側CSPによる分離になります。HTTPのLAN配信はPWAや一部secure-context機能の
完全な確認環境にはなりません。本番Webフォントを確認する場合は、架空データの分離を保ちながら
フォント参照を有効にした別のテスト構成が必要です。将来Service Workerを導入した場合も、
Workerを許可したテスト用HTTPS構成で別途確認してください。

## 公式資料（2026年12月12日確認）

- [Playwright: Browsers / WebKit](https://playwright.dev/docs/browsers#webkit)
- [Playwright: Emulation](https://playwright.dev/docs/emulation)
- [Playwright: CI / Workers](https://playwright.dev/docs/ci#workers)
- [Playwright: BrowserContext route / routeWebSocket](https://playwright.dev/docs/api/class-browsercontext)
- [Playwright: Touch events](https://playwright.dev/docs/touch-events) — 合成イベントでは`isTrusted`を設定できないという制約。今回のアプリはPointerEventを使用。
- [GitHub: ActionsのNode 20撤去完了](https://blog.github.com/changelog/2026-09-23-node-20-is-no-longer-available-in-github-actions/)
- [checkout Releases](https://github.com/actions/checkout/releases)、[setup-node Releases](https://github.com/actions/setup-node/releases)、[upload-artifact Releases](https://github.com/actions/upload-artifact/releases) — PlaywrightのCIサンプルだけでなく、各Actionの後続リリースも確認。
