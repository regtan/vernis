# TASK-0001 · Workers 認証検証

2026-12-30に計測を終え、一時リソースは削除済み。結果は [auth-spike.md](../../docs/design/vernis-mvp/auth-spike.md) を参照。`wrangler tail` は多くのイベントを取りこぼしたため、種別ごとのCPU時間は参考値とする。

専用の使い捨てWorkerとD1で、登録経路、IDログイン、標準scryptのCPU時間を調べる。本体に流用しない。内部APIに招待・Origin・登録回数の検査はない。メールは送信せず呼び出しを数える。テストには example.com だけを使う。

## ローカル

このディレクトリで Node 26 と pnpm 11.11.0 を使う。鍵はローカル専用に毎回生成する。

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm exec wrangler d1 migrations apply DB --local
umask 077
printf 'SPIKE_KEY=%s\nBETTER_AUTH_SECRET=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .dev.vars
pnpm exec wrangler dev --local --port 8791
```

別端末で同じディレクトリから確認する。同一IPで再試行する場合は前回のログインから11秒以上空ける。

```sh
export BASE_URL=http://localhost:8791
export SPIKE_KEY=$(sed -n 's/^SPIKE_KEY=//p' .dev.vars)
pnpm check
```

Ctrl-Cで停止し、起動コマンドに `--var DISABLE_RATE_LIMIT:true` を追加して再起動後、別端末で `COUNT=2 ROUNDS=1 pnpm --silent load` を試せる。制限無効時のcheckは429の検査を省く。

## 一時公開と計測（オーナーのみ）

1. 専用アカウント・対象名とWorkers Paidの適用CPU上限を確認。Wranglerで認証後、`pnpm exec wrangler d1 create vernis-spike-auth` を実行し、wrangler.jsoncのダミーUUIDを置き換える。実IDはコミットしない。
2. `pnpm exec wrangler d1 migrations apply DB --remote` の後、`pnpm exec wrangler deploy`。鍵未設定時は404。別々に生成した十分長いランダム値を `pnpm exec wrangler secret put BETTER_AUTH_SECRET`、次に `pnpm exec wrangler secret put SPIKE_KEY` で対話入力する。BASE_URLに公開先のHTTPSオリジン、SPIKE_KEYに同じ公開用の鍵を環境変数で設定して `pnpm check`。
3. 計測中だけ `pnpm exec wrangler deploy --var DISABLE_RATE_LIMIT:true`。tailには鍵やCookieが含まれ得る。保存先を非公開にし、生ログを共有しない。

```sh
umask 077
mkdir -p .wrangler
pnpm exec wrangler tail --format json > .wrangler/tail.json
# 接続後、別端末で公開先と鍵を設定して実行
pnpm --silent load > .wrangler/load.jsonl
# 最後のイベントを待ち、tailをCtrl-Cで停止してから集計
pnpm summarize .wrangler/tail.json .wrangler/load.jsonl
```

既定は順次4種×20件と同時数1・3・5・10を各5回、計175件。loadのmsは経過時間。CPU統計はtailのcpuTimeまたはcpuTimeMs（ms）を使い、p95は昇順の95%切り上げ順位。outcomesは一意に対応したイベントの内訳。missingは未着、invalidは重複・種別不一致・CPUなし・処理失敗など。いずれも統計から除き終了コード1。loadの件数不足、失敗、CPU未取得があれば合格にしない。版・適用上限・試行数・失敗理由と設計確認項目1〜3の判定を記録する。

## 終了後

失敗時も対象を確認して `pnpm exec wrangler delete vernis-spike-auth`、続いて `pnpm exec wrangler d1 delete vernis-spike-auth` で専用リソースを削除する。公開停止を確認し、UUIDをダミーに戻す。環境変数を解除し、一時ログと鍵を破棄する。
