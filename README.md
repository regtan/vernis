# Vernis

AIツールなどで作ったHTMLをアップロードしてURLで共有し、見た人からコメントとリアクションをもらえるWebサービスです。見る人の会員登録は要りません。

> [!NOTE]
> MVPは実装済みで、主要な操作を検証環境で確認しました。本番は未公開です。[公開前の総点検](docs/operations/release.md)に未確認の項目をまとめています。

## MVPの機能

- **投稿**: HTMLファイルをアップロードすると、推測困難な共有URLを発行する
- **版の管理**: 共有URLを変えずにHTMLを差し替えられ、閲覧者は過去の版も見られる
- **コメント**: ログインしていない人も、名前を入力するだけで書き込める
- **リアクション**: 👍 ❤️ 🔥 😂 🤔 👀 の6種類
- **招待制**: 投稿者のアカウント登録には招待コードが必要

作品の公開一覧と検索は設けません。作品は、共有URLを知っている人だけが閲覧できます。

## 安全性の考え方

アップロードされたHTMLは、任意のスクリプトを含む信頼できないコードとして扱います。

- 作品のHTMLは、本体のサブドメインではない、別のドメインで配信する
- `sandbox` 付きの `iframe` で表示し、`allow-same-origin` は付けない
- 作品を配信するWorkerには、認証情報とデータベースへの接続を持たせない

隔離の詳細と残るリスクは、[アーキテクチャ設計](docs/design/vernis-mvp/architecture.md)に記載しています。

## 技術スタック

| 領域     | 技術                                         |
| -------- | -------------------------------------------- |
| 画面     | React、TanStack Router / Query、Tailwind CSS |
| API      | Hono、Zod                                    |
| 認証     | Better Auth                                  |
| データ   | Cloudflare D1（Drizzle ORM）、Cloudflare R2  |
| 実行環境 | Cloudflare Workers                           |
| 言語     | TypeScript                                   |

バージョンと選定理由は[技術スタック定義](docs/tech-stack.md)を参照してください。

## ローカル開発

Node.js 26 LTS と [package.json](package.json) の `packageManager` で指定した版の pnpmを用意し、リポジトリのルートで初回のみ以下を行います。

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
```

設定の変更は不要です。値を変えたいときだけ、`apps/web/.dev.vars.example` を `.dev.vars` に写して書き換えます。
依存の競合で復元できない場合は、変更元と取り込み先の両方の `package.json` を照合し、宣言を整えてから `pnpm install` でロックファイルを再生成します。差分を確認し、再度 `pnpm install --frozen-lockfile` が通ることを確認してください。

型検査、Biome の検査、ビルドの順に確認してから本体を起動します。整形には `pnpm format` を使います。

```sh
pnpm typecheck
pnpm lint
pnpm build
pnpm dev
```

本体の http://localhost:5173/ が起動したら、別の端末でルートから `pnpm dev:content` を起動します。作品配信は http://localhost:8787/ で待ち受けます。配信側のトップは404が正常です。終了は両端末で Ctrl+C です。

本体の `cloudflare.config.ts` と Workers テストは `apps/web/local.json` の設定を共有します。D1 のローカル操作にも `--config apps/web/local.json --local --persist-to .wrangler/state` を指定します。配信側は同じ保存先の R2 と本体の ContentResolver だけを使います。認証情報は本体にのみ設定してください。

### 招待コードとメール

最初の投稿者の登録には、運営者が発行した招待コードを使います。

```sh
pnpm ops invite:create --local
```

運営者は、共有URLを指定して作品を非公開にできます。データは消えず、`work:unhide` で元に戻せます。

```sh
pnpm ops work:hide <共有URL> --local
```

検証環境では `--local` の代わりに `--remote --env staging`、本番では `--remote --env live` を付けます。D1名と本体URLは `apps/web/environments.json` から取得します。`database.id` が未設定の環境では実行できません。確認時に環境名とD1名を照合してください。

ローカルではメールを外部に送りません。送るはずだった内容は、起動中に http://localhost:5173/__dev/mails で確認できます。

### テスト

- `pnpm test` で単体試験と Workers 結合試験を実行します。通常は `*.test.ts`、Workers 用は `apps/web/src/server` 内に `*.integration.test.ts` を置きます。
- `pnpm test:coverage` は両アプリと共有コードの行カバレッジが合計80%未満なら失敗します。HTMLレポートは `coverage/` に出ます。
- 初回は `pnpm exec playwright install chromium --only-shell` でブラウザを準備します。両ポートを空けて `pnpm test:e2e` を実行すると、本体、作品配信の順に起動します。疎通確認用の経路はテスト時だけ有効になり、D1・R2と接続情報は実行ごとに分け、終了時に `.wrangler/e2e-*` の該当ディレクトリを削除します。

## 運営

以下は本番用です。操作前に対象の環境名とD1名を照合します。検証用の指定は[環境と配備](docs/operations/environments.md)を参照してください。

- **通報対応**　通報対象の共有URLと各版の作品配信URLを控え、`pnpm ops work:hide <共有URL> --remote --env live` で非公開にします。ログアウト状態で両方のURLを開き直し、作品を閲覧できないことを確認します。
- **初回招待**　担当を1人に絞り、発行履歴を確認します。未発行なら `pnpm ops invite:create --remote --env live` で発行し、本人だけが読める個別連絡で渡します。成否が分からないときは、再発行前に対象D1の招待履歴を確認します。
- **D1の復元**　対象環境と復元時点を特定し、書き込みと日次処理を止め、オーナーの承認後にTime Travelで復元します。R2で削除したHTMLは戻りません。各版とR2を照合し、欠損作品は非公開にします。非公開設定も過去の状態に戻るため、通報履歴と照合して非公開を再適用し、両URLで確認します。不一致が残る間は再開を保留します。

## ドキュメント

- [PRD](docs/prd/vernis-mvp.md): 目的と初期の要件
- [要件定義書](docs/spec/vernis-mvp/requirements.md): 確定した要件。PRDと異なる場合はこちらを優先
- [受け入れ基準](docs/spec/vernis-mvp/acceptance-criteria.md)
- [アーキテクチャ設計](docs/design/vernis-mvp/architecture.md)
- [API仕様](docs/design/vernis-mvp/api-endpoints.md)

## ライセンス

[MIT License](LICENSE)
