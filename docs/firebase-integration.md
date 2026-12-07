# Firebase Emulatorを使う結合テスト

確認日: **2026年12月7日（日本時間）**。実測結果は [検証結果](test-results-2026-12-07.md) に記録しています。

## 目的と構成

既存の単一HTML・JavaScript構成を保ち、実際のアプリ画面からFirebase Authentication EmulatorとCloud Firestore Emulatorを利用する結合テストを追加しています。アプリの `index.html` は変更していません。

Playwrightは利用者ごとに独立したブラウザーコンテキストを開き、実際のFirebase Web SDK **10.12.2 compat版**でサインインします。Auth Emulatorが発行するトークンをFirestore Emulatorに渡し、Security Rulesによる認可、書込み、スナップショット受信、画面反映まで確認します。Authオブジェクト、Firestore、書込み結果、スナップショットのモックは使用しません。サーバーの最終状態は `get({ source: 'server' })` で取得し、キャッシュ由来・書込み未確定の結果を成功判定に使わない構成です。

既存の単体テスト **32件**とテストヘルパーは維持しています。`npm test` は従来の単体テストだけを実行します。PR #1のWebKitGTKでの28項目の確認は以前の実施記録で、今回追加した15ケースとは別です。

| ファイル | 役割 |
| --- | --- |
| `package.json` / `package-lock.json` | 開発用依存関係の固定と実行コマンド |
| `firebase.emulators.json` | Auth・Firestore・Hub・ログのローカル設定 |
| `scripts/run-integration.cjs` | 実行前の環境・ポート確認、Emulatorの起動と終了 |
| `tests/integration/config.cjs` | demoプロジェクト、架空アカウント、接続先の固定と検査 |
| `tests/integration/serve.cjs` | アプリの接続先をHTTP応答のメモリ内で切り替えるテスト用サーバー |
| `tests/integration/global-setup.cjs` | Emulatorの接続先確認と架空Authアカウントの作成 |
| `tests/integration/firestore.rules` | 架空アカウントだけを許可するテスト専用ルール |
| `tests/integration/helpers.cjs` | ブラウザー分離、外部通信の拒否、サーバー読取り |
| `tests/integration/sync.spec.cjs` | 同期・競合・月別予算・切断と再接続の11ケース |
| `tests/integration/security.spec.cjs` | アクセス拒否・アカウント切替え・認証失敗の4ケース |
| `tests/integration/playwright.config.cjs` | Chromium/WebKit、タイムアウト、失敗時の記録 |

## 検証する15ケース

各ケースの前にdemoプロジェクトのFirestoreを消去し、終了時にブラウザーコンテキストを閉じます。Authアカウントはテスト起動時に作り直します。データには `alpha@example.test`、`beta@example.test`、`outsider@example.test` と架空の支出・予定を使います。日付は2026年12月を中心に固定し、画面の月移動もテストから行います。

| # | 対象 | 確認する結果 |
| --- | --- | --- |
| 1 | 支出の同期 | Aで追加、Bで編集、Aで削除した内容が相手の画面とサーバーに反映される |
| 2 | 予定の同期 | Bで追加、Aで編集、Bで削除した内容が相手の画面とサーバーに反映される |
| 3 | 支出の同時編集 | 同じ支出を両者が編集したとき、金額とメモが一方の完全な更新内容に収束し、重複しない |
| 4 | 予定の同時編集 | タイトル・時刻・メモが一方の完全な更新内容に収束し、両方の下書きが混在しない |
| 5 | 支出の編集と削除の競合 | Bが削除した支出をAの古い編集画面から保存しても再作成されず、エラーと下書きが残る |
| 6 | 予定の編集と削除の競合 | Bが削除した予定をAの古い編集画面から保存しても再作成されず、エラーと下書きが残る |
| 7 | 異なる月の予算の同時保存 | 2026年12月と2027年1月の更新が両方残り、別月の履歴と旧形式の予算を保持し、再読込み後も表示できる |
| 8 | 同じ月の予算の同時保存 | 金額と余りの扱いが一方の完全な方針に収束し、両画面に反映される |
| 9 | 切断中の支出保存 | 保存中の表示が続き、相手のサーバー読取りには現れず、再接続後に一度だけ反映される。切断中に相手が追加した予定も受信する |
| 10 | 切断中の予定保存 | 保存中の表示が続き、再接続後に一度だけ反映される。切断中に相手が追加した支出も受信する |
| 11 | 切断中の予算保存 | 再接続・サーバー応答までは保存成功を表示せず、相手が更新した別月の予算を保持する |
| 12 | 認証済み未許可アカウント | 支出・予定・予算の取得、一覧、作成、更新、削除の計15操作がすべて `permission-denied` になり、既存データが変わらない |
| 13 | 未ログイン利用者 | 同じ15操作がすべて `permission-denied` になり、既存データが変わらない |
| 14 | 許可済みから未許可への切替え | 同じブラウザー内の切替えでキャッシュ済み共有画面が再表示されず、拒否後のアプリ状態が空になる。許可アカウントへ戻ると再取得できる |
| 15 | 誤ったパスワード | Auth Emulatorが認証を拒否し、共有データを使える状態にならない |

### 同時編集の期待値

現行アプリはFirestoreの `update()` / `set(..., { merge: true })` を使います。同じ記録・同じフィールドへの競合は、サーバーで後に確定した書込みが優先されます。A/Bのどちらが最後になるかは固定せず、サーバーと両画面の収束、一回の保存で送ったフィールド群の整合性を検査します。競合の通知や、両者の下書きを自動合成する仕様は追加していません。

月別予算は `budgetHistory.<月>` の内容をmergeするため、異なる月を同時更新した場合は両方を保持することを要求します。同じ月なら金額と余りの扱いの組が一方の更新内容に揃うことを確認します。

### 切断の再現方法

`firebase.firestore().disableNetwork()` で一方のFirestore通信を止め、`enableNetwork()` で復帰させます。保留された書込みがサーバーに確定する前にUIが成功を表示しないこと、復帰時の送受信、重複の有無を確認します。OS全体のネットワーク切断や、オフラインのままブラウザーを終了・再起動した場合の保留データ永続化は対象外です。

保存済みデータの再起動確認では、`waitForPendingWrites()` でサーバー応答を待ち、`terminate()` で旧ページのFirestore接続を終了した後にページを再読込みします。WebKitでページ破棄中の未終了HTTPストリームがエラーになることを避け、保存済みデータとAuthセッションの復元を確認するためです。保存途中の強制終了や接続を閉じない再読込みは、この確認に含めていません。

## 本番からの分離

プロジェクトIDは **`demo-futari-expense`** に固定しています。Firebase公式では `demo-` プロジェクトには実リソースがなく、起動していないサービスを呼び出しても失敗する構成を案内しています。AuthとFirestoreのプロジェクトIDも同じ値に揃えています。[公式: demoプロジェクトとEmulator接続](https://firebase.google.com/docs/emulator-suite/connect_auth)

| 用途 | 接続先 |
| --- | --- |
| テスト用アプリ | `http://127.0.0.1:4173` |
| Authentication Emulator | `http://127.0.0.1:9099` |
| Firestore Emulator | `http://127.0.0.1:8080` |
| Emulator Hub | `http://127.0.0.1:4400` |
| ログ用ポート | `127.0.0.1:4500` |
| FirestoreのWebSocket | `127.0.0.1:9150` |

Emulator UIは無効です。これらのポートに別プロセスがいる場合は、既存環境へ接続せず起動前に停止します。CLIに任意のproject ID・host・portを渡す入口は設けていません。

テストサーバーは、読み込んだHTMLのFirebase設定を架空値に差し替え、既存と同じバージョンのSDKをローカルの `node_modules/firebase/` から配信します。`index.html` のファイル本体や本番接続設定を書き換えません。置換対象が想定から変わった場合はassertで停止します。外部フォント参照を取り除き、CSPとPlaywrightの通信制御の両方で、アプリからの通信を上表のアプリ・Auth・Firestoreに限定します。想定外の通信、CSP違反、未処理の画面エラーはテスト失敗として扱います。

Firebase Auth SDKはSafari系でGoogle OAuthの補助スクリプトを先読みしようとします。この既知の `https://apis.google.com/js/api.js?onload=__iframefcb...` に対する **CSPによる遮断**だけは期待される事象として、各テストの `network-isolation` 添付に記録します。通信は許可せず、SDKも置き換えません。URL・directive・強制遮断の一致を検査し、他の違反や実際の外部リクエストは失敗させます。

実行スクリプトは `CI=1` と `NO_UPDATE_NOTIFIER=1` を子プロセスに設定し、一時的な `XDG_CONFIG_HOME` 内に `usage: false` のFirebase CLI設定を作ります。CLIの更新・お知らせ確認、通常の設定に保存されたログイン情報の再利用、利用状況送信の有効化を抑止します。一時設定はCLI終了時に削除されます。通常のFirebaseログイン設定は変更しません。

初回のnpm依存関係、Playwrightブラウザー、Firestore Emulator本体の取得には外部ダウンロードが必要です。「アプリのテスト通信がローカルに限定される」ことと、「初期導入もインターネット不要」であることは別です。

### Security Rulesの検証範囲

**本番にデプロイされているSecurity Rulesは、このリポジトリから確認できていません。** `tests/integration/firestore.rules` は `index.html` のメール許可リスト例を、架空のA/Bアカウントに置き換えたテスト専用ファイルです。テストでは、このファイルをロードしたFirestore Emulatorが未許可利用者を拒否することを確認します。本番のアクセス制御を実証したものではありません。

このルールファイルは本番にデプロイしないでください。手順中に `firebase deploy`、本番のルール更新、本番データの読取り・書込みはありません。将来本番ルール自体を検証する場合は、そのルールの管理方法を確定したうえで、同じローカル実行方式に組み込みます。

## Macでの再現手順

### 1. 実行環境

Node.js **22系または24系**、JDK **21以上**を使用します。依存関係は `package-lock.json` で固定しており、Firebase SDK 10.12.2、Firebase CLI 15.38.1、Playwright Test 1.65.2です。Firebase CLIのローカル実体でもJava最低メジャーバージョンが21であることを確認しています。[公式CLIリリースノート](https://firebase.google.com/support/release-notes/cli)

Homebrewを利用して新しく導入する場合の例です。既に適合するNode/Javaがあればインストールは不要です。

```sh
brew install node@24 openjdk@21
export PATH="$(brew --prefix node@24)/bin:$(brew --prefix openjdk@21)/bin:$PATH"
node --version
npm --version
java -version
```

この `PATH` の変更は現在のターミナルだけに適用されます。Node22を既に利用している場合は、その環境でも実行できます。[Homebrew: node@24](https://formulae.brew.sh/formula/node@24) / [Homebrew: openjdk@21](https://formulae.brew.sh/formula/openjdk@21)

### 2. 依存関係とブラウザーを取得

今回の追加ファイルを含む作業コピーのルートで実行します。次の `/path/to/futari-expense` は手元の配置場所に置き換えてください。

```sh
cd /path/to/futari-expense
npm ci
npx playwright install webkit
```

`npm ci` を使い、ロックファイルどおりに取得します。Firebaseへのログイン、本番のサービスアカウント、実在するメールアドレスは不要です。Playwrightの版ごとに必要なブラウザーが異なるため、OS標準のChrome/Safariの有無とは別にブラウザー取得を行います。[公式: ブラウザーの導入](https://playwright.dev/docs/browsers)

### 3. 単体テストと結合テストを実行

```sh
npm run test:all
```

単体テスト32件が成功した後、Auth/Firestore Emulatorを起動し、WebKitで結合テスト15ケースを実行します。今回実測したWebKitを既定にしています。テスト完了後はEmulatorとテスト用サーバーが終了します。初回はFirestore Emulatorのダウンロードも行われます。すべて成功した場合は終了コード0になります。

別々に実行する場合は次のコマンドです。

```sh
npm run test:unit
npm run test:integration
```

安全確認とEmulator起動をまとめたnpmコマンドを使ってください。`npx playwright test` の直接実行は、必要な専用環境変数がなければ停止する設計です。

### 4. ブラウザーを明示する場合

```sh
npm run test:integration:webkit

# Chromiumも追加で確認する場合
npx playwright install chromium
npm run test:integration:chromium
```

同じ15ケースを指定ブラウザーで実行します。`test:all` はWebKitのみで、Chromiumの実行は含みません。両ブラウザーの実行は固定ポートを共有するため、順番に行ってください。Playwright WebKitでの合格は、iPhone実機や製品版Safariでの合格を意味しません。[公式: Playwright WebKitの範囲](https://playwright.dev/docs/browsers#webkit)

## 失敗時の切り分け

| 状況・メッセージ | 確認と対応 |
| --- | --- |
| `JDK 21 or later is required` | 同じターミナルで `java -version` を実行し、21以上か確認する。Homebrewで導入したJDKの `bin` を上記の方法で `PATH` に追加する |
| npmのNode engine警告・互換性エラー | `node --version` を確認し、Node22または24に切り替えて `npm ci` をやり直す |
| `Unset GOOGLE_APPLICATION_CREDENTIALS` / `Unset FIREBASE_TOKEN` | テスト用のターミナルで該当変数を `unset` する。認証ファイルや通常のFirebaseログイン情報そのものを削除する必要はない |
| `GCLOUD_PROJECT must be ...` など | エラーに出た環境変数をテスト用ターミナルで `unset` し、npmコマンドに固定設定を任せる。`FIREBASE_CONFIG` の別プロジェクト設定も同様 |
| `Port ... is in use` | 対象ポートを使う既存のEmulatorや開発サーバーを確認して、そのプロセスを通常の方法で終了する。使用中のポートを自動で乗っ取る動作はしない |
| `EACCES` / `EPERM` | 作業コピーとツールのキャッシュの書込み権限、ブラウザー・Java子プロセスの起動制限を確認する。テスト本体を `sudo` で起動する必要はない |
| ブラウザーの実行ファイルが見つからない | `npm ci` の後に、実行したいブラウザーの `npx playwright install chromium` または `... install webkit` を実行する |
| npm/ブラウザー/JAR取得の403、証明書エラー、タイムアウト | 最初に失敗したURLと段階を確認する。許可されたネットワーク、組織指定のプロキシ・証明書設定を使って取得を再試行する。これはアプリの検証が失敗したこととは区別する |
| 許可アカウントでも `permission-denied` | `firebase.emulators.json`、テストルール、架空メールアドレスが揃っているか確認する。本番ルールを緩める必要はない |
| `App initialization changed; review test adapter` | アプリの初期化コードと `serve.cjs` の置換箇所が変わっている。設定置換とEmulator接続位置を確認してからadapterを修正する |
| `Blocked request` / `CSP` の検出 | テストが拒否したURLと発生箇所を確認する。新しい外部依存を追加した場合、テストに必要なローカル配信方法を用意する |

Macで4173番ポートを調べる例です。エラーに示されたポートへ読み替えます。

```sh
lsof -nP -iTCP:4173 -sTCP:LISTEN
```

初期導入に必要なネットワークアクセスができない場合は、認証・Firestoreをモックに置き換えて合格扱いにはせず、どの取得・起動段階で止まったかを記録してください。

### HTMLレポートとtrace

PlaywrightはHTMLレポートを `playwright-report/`、失敗時のtrace・スクリーンショットを `test-results/integration/` 以下に保存する設定です。ブラウザー起動前・Emulator起動前の失敗では、traceや画面画像が作られない場合があります。

```sh
npx playwright show-report playwright-report
```

HTMLレポートから失敗ケースのtraceを開けます。traceファイルを直接指定する場合は、実際に作られたパスを使います。

```sh
npx playwright show-trace test-results/integration/実際のケース名/trace.zip
```

Emulator起動に関する詳細は、存在する場合はルートの `firebase-debug.log` / `firestore-debug.log` も確認します。生成物は `.gitignore` の対象です。再実行でレポートが置き換わることがあるため、複数回の結果を比較する場合は必要なレポートを先に別の場所へ保存してください。[公式: Trace Viewer](https://playwright.dev/docs/trace-viewer)

## 未検証の範囲と保守

このスイートでは、Google OAuthの実際のポップアップ・リダイレクト、Google側のログイン画面、iPhone実機、オフライン状態で終了・再起動した際のデータ永続化を検証していません。Auth Emulatorへのemail/passwordサインインは実際に実行しますが、実在アカウントでGoogleに接続することはありません。

アカウント切替えのケースは、共有画面の非表示、認可拒否後のアプリ状態消去、サーバーでのアクセス拒否を確認します。現行アプリには、ログアウト直後の状態や非表示DOM、SDKのメモリー内キャッシュが残る箇所があります。共有端末上のデータを完全に消去したことを保証するテストではなく、この挙動の修正も今回の変更には含めていません。

Firestore Emulatorには、本番とすべてのトランザクション挙動が一致するわけではない等の制約があります。同時編集はこのアプリの現行の通常書込みと観測できる収束を検証します。本番の負荷・通信遅延・障害すべてを再現するものではありません。[公式: Firestore Emulatorと本番の差異](https://firebase.google.com/docs/emulator-suite/connect_firestore#how_the_cloud_firestore_emulator_differs_from_production)

SDKを更新する場合は、アプリのCDN URL、`package.json`、ロックファイル、`tests/integration/config.cjs` の `sdkVersion` を揃えます。初期化処理を変更する場合は `serve.cjs` の置換位置も見直します。既存の単体テストは引き続き併用し、結合テストだけで置き換えないでください。

## 公式資料

以下は2026年12月7日に確認した一次資料です。バージョン要件は今回固定した依存関係と併せて判断し、将来の更新時には再確認してください。

- [Authentication Emulatorへの接続とdemoプロジェクト](https://firebase.google.com/docs/emulator-suite/connect_auth)
- [Firestore Emulatorへの接続・データ消去・制約](https://firebase.google.com/docs/emulator-suite/connect_firestore)
- [Emulator Suiteの構成・emulators:exec・CI](https://firebase.google.com/docs/emulator-suite/install_and_configure)
- [Firestore Security RulesのEmulatorテスト](https://firebase.google.com/docs/firestore/security/test-rules-emulator)
- [Firestoreのオフライン動作・disableNetwork/enableNetwork](https://firebase.google.com/docs/firestore/manage-data/enable-offline)
- [Firebase CLIリリースノート](https://firebase.google.com/support/release-notes/cli)
- [Playwrightのブラウザー導入](https://playwright.dev/docs/browsers)
- [PlaywrightのCLI](https://playwright.dev/docs/test-cli)
- [Playwright Trace Viewer](https://playwright.dev/docs/trace-viewer)
