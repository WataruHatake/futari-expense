# 結合テストの検証結果 — 2026年12月7日

**既存単体テスト32件、新規結合テスト15ケースがすべて成功しました。** スキップ・自動再試行はありません。結合テストは本番アプリと同じFirebase compat SDKを使い、ローカルのAuthentication EmulatorとFirestore Emulatorで実行しています。

対象の基準コミット: `9919039c076054fc726940e49839973578397dc9`（PR #1のマージ済みmain）。`index.html`、既存の単体テスト4ファイル、既存ヘルパーは変更していません。本番Firebaseの設定・データ・ルールも変更していません。

## 最終実行

```sh
PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 npm run test:all
```

| 検証 | 結果 |
| --- | --- |
| 既存単体テスト | 32 passed / 0 failed / 0 skipped |
| WebKit＋Auth／Firestore Emulator | 15 passed / 0 failed / 0 skipped |
| npmコマンド終了コード | 0 |
| 結合テストの報告実行時間 | 29.3秒（初回の依存取得時間は含まない） |
| 本番project IDへの環境変数上書き | Emulator起動前に拒否 |
| 外部Firestoreホストへの環境変数上書き | Emulator起動前に拒否 |
| Firebase認証トークンの環境変数指定 | Emulator起動前に拒否 |

生の最終実行ログ: [test-results-2026-12-07.log](test-results-2026-12-07.log)

### 実行環境

| 項目 | 実測値 |
| --- | --- |
| OS | Linux x86_64（Debian 13用WebKit配布物） |
| Node.js | 24.22.3 |
| npm | 11.19.1 |
| Java | OpenJDK 21.0.13.1 |
| Firebase Web SDK | 10.12.2 compat（アプリと同じ版） |
| Firebase CLI | 15.38.1 |
| Firestore Emulator | 1.22.0 |
| Playwright Test | 1.65.2 |
| ブラウザー | WebKit 27.2 / revision 2388、headless WPE |
| ブラウザー表示設定 | 390×844、ja-JP、Asia/Tokyo |
| Project | demo-futari-expense |

このLinux環境では、Playwrightのホスト検査が非headless用GTKライブラリの不足も報告しました。実行するheadless WPEのMiniBrowser・WebProcess・NetworkProcessには欠けた共有ライブラリがないことを `ldd` で確認し、ブラウザーの実起動も確認したうえで、この実行コマンドだけに `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1` を付けています。テストの省略やブラウザーのモックはしていません。リポジトリの実行スクリプトにはこの設定を追加しておらず、Macの通常手順では不要です。

Chromiumの取得は、この環境では配布URLのHTTP 403により完了しなかったため、Chromiumでの合格は未確認です。実測できたWebKitを `npm run test:integration` と `npm run test:all` の既定にしています。Mac上での実行自体は未実施で、[再現手順](firebase-integration.md#macでの再現手順)を用意しています。

## 実測した結果

- 支出と予定それぞれの追加・編集・削除が、独立した2アカウントの画面へ同期しました。
- 同じ支出・予定・月別予算の同時編集は、サーバーと両画面が一方の完全な保存内容へ収束しました。勝者のアカウントは固定していません。
- 相手が削除した支出・予定に古いフォームから保存すると、削除エラーと下書きが残り、サーバー上の記録は復活しませんでした。
- 別々の月に同時保存した予算は、旧形式の予算・既存の別月履歴を含めて保持され、接続を終了してページを再起動した後も復元できました。
- Firestore通信を切断して支出・予定・予算を保存すると、サーバー応答まで保存中の表示が続きました。再接続後は重複なく反映され、相手が切断中に保存した変更も受信できました。
- 認証済みの未許可アカウントと未ログイン利用者について、支出・予定・予算の取得／一覧／作成／更新／削除、各15操作がすべてサーバー側で `permission-denied` になりました。許可アカウントで再取得して、元の記録が変わらず不正な作成もないことを確認しました。
- 許可アカウントのデータを読み込んだブラウザーを未許可アカウントへ切り替えても、共有画面が再表示されませんでした。認可拒否後のアプリ状態消去と、別の許可アカウントでの再取得も確認しました。
- 誤ったパスワードはAuth Emulatorに拒否されました。

## 判断の限界

1. **本番に適用中のSecurity Rulesは未確認です。** Emulatorのルールは `index.html` の例を架空メールアドレスへ置換したものです。今回の成功は本番ルールの安全性を証明しません。
2. 認証は実Auth Emulatorへのemail/passwordサインインです。Googleの実OAuth画面・ポップアップ・リダイレクト、iPhone実機・製品版Safariは未検証です。
3. 同時編集は現行の後勝ち仕様を確認したものです。両者の編集の自動合成や競合通知を実装したわけではありません。
4. 切断はFirestore SDKの `disableNetwork()` / `enableNetwork()` を使用しています。端末の通信断全般や、オフライン状態で終了したアプリの未送信データ保持は未検証です。再起動確認はサーバー応答待ち・接続終了後に行っています。
5. アカウント切替えの検証は画面非表示とサーバー認可が対象です。現行実装に残る非表示DOM・SDKキャッシュ等の完全消去は確認・修正していません。

Firebase Auth SDKの既知のGoogle補助スクリプト先読みは、CSPで強制遮断した事象として記録しています。その他の外部リクエスト、CSP違反、未処理の画面エラーは最終実行で検出されていません。接続先の変更はテストサーバーのHTTP応答内だけで行い、本体コードと本番設定は維持しています。
