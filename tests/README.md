# テストとCI

## ローカルでの実行

Node.js 24.xとnpmを使用します。アプリ本体は引き続き静的HTMLとJavaScriptで動作し、
ビルド処理は不要です。Node.jsのメジャーバージョンは`.nvmrc`をCIと共用します。

リポジトリのルートで実行してください。nvmを使っているMacでは、先に
`nvm install`と`nvm use`で`.nvmrc`のバージョンを選択できます。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

CIと同じタイムゾーン・実行コマンドで確認する場合:

```sh
TZ=Asia/Tokyo npm run test:unit
```

現在、npmの外部依存パッケージはありません。`package-lock.json`をコミットし、
将来テスト用パッケージを追加するときも`npm ci`で同じ依存関係を再現します。
インストール時のライフサイクルスクリプトは実行しません。

## 既存の回帰テスト

`npm test`は`npm run test:unit`を呼び出します。対象は`tests/`直下の
`*.test.cjs`だけで、新しい単体テストファイルも同じ命名で自動的に対象になります。
Node.js標準の`node:test`を使い、既存の4ファイル・32件を維持しています。

| ファイル | 主な確認内容 |
| --- | --- |
| `app.test.cjs` | 保存失敗と再試行、二重送信、削除済み明細、読み取り拒否、アカウント切り替え |
| `budget.test.cjs` | 月別予算、旧形式の読み込み、繰越、編集途中の入力の保持 |
| `display-and-plans.test.cjs` | 個人別テーマ・起動タブ、ストレージ、予定の入力 |
| `money.test.cjs` | 金額の検証、割り勘、端数、精算額 |

`helpers/app.cjs`は実際の`index.html`内のアプリコードを読み込み、
DOM・Firebase Authentication・Firestoreをメモリ内のテスト実装に置き換えます。
外部URLの`script`は読み込まず、本番Firebaseへの接続や実データの操作は行いません。
ブラウザの描画、実際の通信、Firestore Security Rulesの検証はこのテストの対象外です。

## GitHub Actions

`.github/workflows/ci.yml`の`CI`ワークフローで`Unit tests`ジョブを実行します。

| イベント | 実行条件 |
| --- | --- |
| `pull_request` | すべてのPRの作成・更新（headへのpush）・再オープン。ドラフトも対象 |
| `push` | `main`へのpush。PRをマージしたコミットも対象 |
| `workflow_dispatch` | 手動実行。GitHub上で利用するには、このワークフローがデフォルトブランチに存在する必要あり |

PRではGitHubが用意するマージ結果を標準のcheckout動作で検証します。
競合のあるPRや、GitHubの設定で実行承認を待つforkのPRなどでは、実行されない場合があります。
変更パスによる絞り込みはしません。同じPRの新しい実行は古い実行をキャンセルします。
`main`へのpushと手動実行は実行IDごとに分け、別の実行をキャンセルしません。

Ubuntu 24.04、Node.js 24.x、`TZ=Asia/Tokyo`で、依存関係の準備後に
`npm run test:unit`を実行します。失敗はそのままジョブの失敗となり、5分でタイムアウトします。
テスト結果はジョブのログに表示されます。

トークン権限は`contents: read`のみで、checkout後にGitの認証情報を残しません。
Firebaseの認証情報・Secrets・デプロイ処理は不要です。
Actionsはリリースに対応する完全なコミットSHAで固定しています。更新時は
公式リリースとタグのSHAを確認し、SHAと横のバージョンコメントを一緒に更新してください。

ワークフローを追加するだけでは、失敗したPRのマージ禁止までは設定されません。
必須チェックにする場合は、最初の成功後にリポジトリのRulesetsまたはブランチ保護で
`Unit tests`を指定してください。

## ブラウザ・Firebase Emulatorテストを追加するとき

将来のテストは次の単位で追加します。以下のコマンド名とフォルダは拡張時の方針であり、
現時点ではブラウザ・Emulatorテストや空の成功ジョブは追加していません。

| 種類 | 配置 | npmスクリプト | CIジョブ |
| --- | --- | --- | --- |
| 単体テスト（実装済み） | `tests/*.test.cjs` | `test:unit` | `unit` |
| ブラウザ（追加時） | `tests/browser/` | `test:browser` | `browser` |
| Firebase結合（追加時） | `tests/emulator/` | `test:emulator` | `emulator` |

それぞれのジョブが必要なランタイムと依存関係を準備し、専用スクリプトを実行する形にします。
ブラウザ・Emulatorの依存関係は追加時に`devDependencies`とロックファイルへ記録します。
ブラウザのインストールなどが必要なら、`--ignore-scripts`を外すのではなく、
専用ジョブに明示的な準備ステップを追加します。単体テストの探索範囲は広げず、
ブラウザやJavaが入っていない環境でも既存のテストを実行できる状態を保ちます。

ブラウザテストではローカルサーバーを使い、Firebase SDKをテスト実装に差し替えるか、
テスト専用設定でEmulatorへ接続します。実ブラウザで`index.html`をそのまま開くと
埋め込まれた本番設定が使われるため、ページ読み込み前の差し替えと外部通信の遮断を実装してください。

Emulatorテストでは、実在のプロジェクトに接続しない`demo-`で始まるプロジェクトID
（例: `demo-futari-expense`）、架空のアカウント・データ、テスト専用の設定を使い、
検証対象のSecurity RulesをEmulatorへ読み込みます。
アプリとEmulatorのプロジェクトIDを一致させ、Auth・Firestoreの接続先を
`127.0.0.1`のEmulatorへ明示的に設定します。設定が欠ける場合は、本番へフォールバックせず
テストを失敗させてください。必要なEmulatorは`firebase emulators:exec --only auth,firestore`
を使う専用スクリプトで起動・終了し、プロジェクトIDと設定ファイルも明示します。
本番のサービスアカウント、`firebase login`、デプロイ操作は使いません。

## 参考資料

2026-12-07確認。

- [GitHub Actionsの実行イベント](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)
- [Node.jsのリリースとサポート状況](https://nodejs.org/en/about/previous-releases)
- [actions/checkout v7.0.1](https://github.com/actions/checkout/releases/tag/v7.0.1)
- [actions/setup-node v7.2.0](https://github.com/actions/setup-node/releases/tag/v7.2.0)
- [Firebase Emulatorへの接続とデモプロジェクト](https://firebase.google.com/docs/emulator-suite/connect_firestore)
