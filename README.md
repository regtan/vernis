# Vernis

AIツールなどで作ったHTMLをアップロードしてURLで共有し、見た人からコメントとリアクションをもらえるWebサービスです。見る人の会員登録は要りません。

> [!NOTE]
> 開発環境と本体・作品配信の骨組みまで用意しています。サービスとしてはまだ動作しません。

## MVPで作る機能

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

Node.js 26 LTS と pnpm 11（11.11.0）を用意し、リポジトリのルートで初回のみ以下を行います。

```sh
pnpm install --frozen-lockfile
cp -n apps/web/.dev.vars.example apps/web/.dev.vars
```

`BETTER_AUTH_SECRET` は現在は空で起動できます。実値は手元の `.dev.vars` にだけ記入してください。
依存の競合で復元できない場合は、変更元と取り込み先の両方の `package.json` を照合し、宣言を整えてから `pnpm install` でロックファイルを再生成します。差分を確認し、再度 `pnpm install --frozen-lockfile` が通ることを確認してください。

型検査、Biome の検査、ビルドの順に確認してから本体を起動します。整形には `pnpm format` を使います。

```sh
pnpm typecheck
pnpm lint
pnpm build
pnpm dev
```

通常は http://localhost:5173/ でタイトルが「Vernis」の空白ページが開きます。終了は Ctrl+C です。作品配信との連携とテスト基盤は今後追加します。

## ドキュメント

- [PRD](docs/prd/vernis-mvp.md): 目的と初期の要件
- [要件定義書](docs/spec/vernis-mvp/requirements.md): 確定した要件。PRDと異なる場合はこちらを優先
- [受け入れ基準](docs/spec/vernis-mvp/acceptance-criteria.md)
- [アーキテクチャ設計](docs/design/vernis-mvp/architecture.md)
- [API仕様](docs/design/vernis-mvp/api-endpoints.md)

## ライセンス

[MIT License](LICENSE)
