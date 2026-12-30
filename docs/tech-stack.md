# Vernis 技術スタック定義

## 生成情報
- **生成日**: 2026-12-30
- **生成ツール**: init-tech-stack
- **プロジェクトタイプ**: フルスタックWebアプリケーション（新規構築）
- **チーム規模**: 個人開発
- **開発期間**: 短期プロジェクト（3〜6ヶ月）
- **関連文書**: [MVP PRD](prd/vernis-mvp.md)

## プロジェクト要件サマリー
- **パフォーマンス**: 投稿者100人、作品数千件、同時100人程度。作品ページは3秒以内に操作可能（仮目標）
- **セキュリティ**: 基本レベル + アップロードされたHTMLの隔離（必須）
- **技術スキル**: TypeScript / React系、DB設計・クラウド
- **学習コスト許容度**: 積極的に新技術
- **デプロイ先**: Cloudflare
- **予算**: バランス重視（Workers Paid、月額5ドルから）

## フロントエンド
- **フレームワーク**: React 19.3
- **言語**: TypeScript 7.1
- **バンドラー**: Vite 8.4 + `@cloudflare/vite-plugin` 2.2
- **ルーティング**: TanStack Router 1.x
- **サーバー状態管理**: TanStack Query 5.x
- **スタイル**: Tailwind CSS 4.3

## バックエンド
- **実行環境**: Cloudflare Workers
- **フレームワーク**: Hono 5.0
- **入力検証**: Zod 4.6 + `@hono/zod-validator` 0.9
- **ORM**: Drizzle ORM 0.45 / drizzle-kit 0.31
- **認証**: Better Auth 1.7 + `username` プラグイン（IDとパスワード、メールによる再設定）
- **メール**: Cloudflare Email Sending（ベータ）。差し替え可能な構成にする

## データ
- **メインDB**: Cloudflare D1（SQLite）。利用者、作品情報、コメント、リアクション
- **ファイル**: Cloudflare R2。アップロードされたHTML本体
- **キャッシュ**: MVPでは導入しない

### 設計方針
- HTML本体はDBに入れず、D1にはR2のキーだけを保存する
- R2のバケットは公開せず、作品配信用Workerを経由して返す

## 選択理由
- 画面、API、DB、ファイル保存をCloudflareにまとめ、一人で運用しやすくする
- 慣れているTypeScript / Reactを使い、画面とAPIで型を共有する
- レスポンスヘッダーをWorkerで制御でき、作品の隔離要件（PRD S1〜S4）を満たせる

## 開発環境
- **ランタイム**: Node.js 26 LTS
- **パッケージマネージャー**: pnpm 11
- **ローカル実行**: Vite + Wrangler 4（D1とR2もローカルで再現）
- **コンテナ**: 使用しない
- **単体・結合テスト**: Vitest 4.1 + `@cloudflare/vitest-pool-workers` 0.23
- **E2Eテスト**: Playwright 1.66
- **リンター・フォーマッター**: Biome 2.6
- **型チェック**: tsc
- **CI/CD**: GitHub Actions

### バージョンの制約
- Vitestは4.1系に固定する。`@cloudflare/vitest-pool-workers` 0.23がVitest 5に対応していないため（2026-12-30時点）

## インフラ・デプロイ
- **本体Worker**: 画面、API、ログイン（本体ドメイン）
- **作品配信Worker**: R2のHTMLだけを配信（作品ドメイン）
- **ドメイン**: 本体は独自ドメイン、作品配信は `workers.dev` を使う（本番も同じ）。`workers.dev` はブラウザから見て本体と別のサイトになる。本体のサブドメインで作品を配信しない。規模が広がったら、作品用の独自ドメインを検討する

## セキュリティ
- 作品は `sandbox` 付き `iframe` で表示し、`allow-same-origin` を付けない
- 作品配信WorkerのレスポンスにもCSP `sandbox` を付ける
- 作品配信Workerには認証情報とD1の接続を持たせず、本体Workerへ問い合わせて配信可否を判定する
- 入力はすべてサーバー側で検証する
- 秘密情報はWranglerのsecretで管理し、リポジトリに入れない
- 依存パッケージの脆弱性を定期的に確認する

## 品質基準
- **テストカバレッジ**: 80%以上
- **型安全性**: TypeScript `strict`
- **パフォーマンス**: Lighthouse 90点以上（作品の中身を除く本体画面）
- **アクセシビリティ**: WCAG 2.1 AA準拠

## 推奨ディレクトリ構造

```
./
├── apps/
│   ├── web/              # 本体Worker
│   │   ├── src/client/   # React
│   │   ├── src/server/   # Hono API、認証、DB
│   │   ├── migrations/   # D1マイグレーション
│   │   └── wrangler.jsonc
│   └── content/          # 作品配信Worker
│       ├── src/
│       └── wrangler.jsonc
├── packages/
│   └── shared/           # 共有する型と検証スキーマ
├── e2e/                  # Playwright
├── docs/
├── biome.json
├── pnpm-workspace.yaml
└── package.json
```

## 更新履歴
- 2026-12-30: 初回生成
