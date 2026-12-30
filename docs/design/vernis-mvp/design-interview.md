# Vernis MVP 設計ヒアリング記録

**作成日**: 2026-12-30

既存実装がないため、既存コードの分析は省略した。

## 質問と回答

| # | 質問 | 背景 | 回答 | 設計への影響 |
|---|---|---|---|---|
| Q1 | 設計の規模 | 作成する文書を決めるため | フル設計 🔵 | 全文書を作成 |
| Q2 | 認証の作り方 | Better Authの登録にはメールアドレスが必須と判明したため | 当初は「小さく自作」。Cloudflareのメール送信を確認後、「Better Auth + メール」に変更 🔵 | メールアドレスの登録とメールによる再設定を採用し、復旧コードを廃止 |
| Q3 | 有料プランの利用 | scryptが無料プランのCPU上限10msを超える見込みのため | 有料プラン前提 🔵 | Workers Paidを前提に設計 |
| Q4 | 他の人の反応の反映方法 | 要件に定めがなかったため | 30秒ごとの自動更新を承認 🔵 | 30秒ごとの再取得を採用（REQ-042） |

## 確認した事実

- Better Authの `username` プラグインは、メールアドレスによる登録にIDを追加する仕組みである
- Better Authの標準のパスワードハッシュはscryptである
- scrypt（N=16384、r=16、p=1）は、手元のMacで1回約60msのCPU時間を使った。Workers上では未計測
- Cloudflare Email Sendingはベータで、有料プランなら任意の宛先に送信でき、月3,000通が含まれる
- D1は対話型トランザクションに対応しない
- Workers Rate Limitingの上限は拠点ごとの概算である

参照（2026-12-30に確認）:

- https://www.better-auth.com/docs/plugins/username
- https://www.better-auth.com/docs/concepts/rate-limit
- https://developers.cloudflare.com/email-service/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/platform/pricing/

## 残課題

- [architecture.md](architecture.md) の「実装時に最初に確認すること」
