# Vernis

AIツールなどで作ったHTMLをアップロードしてURLで共有し、見た人からコメントとリアクションをもらえるWebサービスです。見る人の会員登録は要りません。

> [!NOTE]
> 要件定義と設計が完了した段階です。実装はこれからで、まだ動作しません。

## MVPで作る機能

- **投稿**: HTMLファイルをアップロードすると、推測困難な共有URLを発行する
- **版の管理**: 共有URLを変えずにHTMLを差し替えられ、閲覧者は過去の版も見られる
- **コメント**: ログインしていない人も、名前を入力するだけで書き込める
- **リアクション**: 👍 ❤️ 🔥 😂 🤔 👀 の6種類
- **招待制**: 投稿者のアカウント登録には招待コードが必要

作品の公開一覧と検索は設けません。作品は、共有URLを知っている人だけが閲覧できます。

## 安全性の考え方

アップロードされたHTMLは、任意のスクリプトを含む信頼できないコードとして扱います。

- 作品のHTMLは、本体とは登録ドメインから異なる専用ドメインで配信する
- `sandbox` 付きの `iframe` で表示し、`allow-same-origin` は付けない
- 作品を配信するWorkerには、認証情報とデータベースへの接続を持たせない

隔離の詳細と残るリスクは、[アーキテクチャ設計](docs/design/vernis-mvp/architecture.md)に記載しています。

## 技術スタック

| 領域 | 技術 |
|---|---|
| 画面 | React、TanStack Router / Query、Tailwind CSS |
| API | Hono、Zod |
| 認証 | Better Auth |
| データ | Cloudflare D1（Drizzle ORM）、Cloudflare R2 |
| 実行環境 | Cloudflare Workers |
| 言語 | TypeScript |

バージョンと選定理由は[技術スタック定義](docs/tech-stack.md)を参照してください。

## ドキュメント

- [PRD](docs/prd/vernis-mvp.md): 目的と初期の要件
- [要件定義書](docs/spec/vernis-mvp/requirements.md): 確定した要件。PRDと異なる場合はこちらを優先
- [受け入れ基準](docs/spec/vernis-mvp/acceptance-criteria.md)
- [アーキテクチャ設計](docs/design/vernis-mvp/architecture.md)
- [API仕様](docs/design/vernis-mvp/api-endpoints.md)

## ライセンス

[MIT License](LICENSE)
