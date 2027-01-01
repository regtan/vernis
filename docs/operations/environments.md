# 環境の構築と配備

**状態**: 検証環境は配備済みで、下の「確認の結果」の項目を確認した。本番環境は、まだ作っていない。

本番の環境名は `live` とする。ビルドは環境を指定しないと `production` になるため、指定を忘れたビルドが本番の設定にならないようにする。

## 環境ごとの資源

| 項目 | 検証（`staging`） | 本番（`live`） |
|---|---|---|
| 本体のURL | `https://staging.vernis.cc` | `https://vernis.cc` |
| 本体のWorker | `vernis-web-staging` | `vernis-web-live` |
| 作品配信のWorker | `vernis-content-staging`（`workers.dev`） | `vernis-content-live`（`workers.dev`） |
| D1 | `vernis-staging` | `vernis-live` |
| R2（非公開） | `vernis-works-staging` | `vernis-works-live` |
| メールの宛先 | `MAIL_ALLOWLIST` にある宛先だけ | 制限なし |

設定は `apps/web/environments.json` と `apps/content/wrangler.jsonc` にある。`contentOrigin` と `database.id` は資源を作ってから入れる。本番はまだ空で、空のまま公開用のビルドをすると失敗する。

ログには、アプリが出す経路、状態、件数だけを残す。Cloudflareが呼び出しごとに残す記録は、確認メールのリンクのトークンを含むため止める。

## 運営者コマンド

`pnpm ops` の `invite:create`、`work:hide`、`work:unhide` では、検証に `--remote --env staging`、本番に `--remote --env live` を指定する。ローカルでは `--local` だけを指定する。

D1名と本体URLは `apps/web/environments.json` の同じ環境から取得する。`database.id` が未設定の場合や共有URLが別環境の場合はSQLを実行しない。書き込みの確認時は環境名とD1名を照合する。

## 費用の見積もり

料金は2026-12-31にCloudflareの公式文書で確認した。月額、米ドル、税別。Workers Paidの込み分は、同じアカウントのほかのWorkerと共有する。

### 前提

- 投稿者100人、作品5,000件、1作品あたり3版、1版1MB
- 作品ページの表示は月10万回、1回あたり15要求。画面のファイルもWorkerを通るため数える
- 表示中は30秒ごとに2要求。コメントが50件増えるごとに1要求増える
- CPU時間は1要求10ミリ秒と仮定した。実測はTASK-0045で行う

| 項目 | 単価 | 通常（100人が毎日2時間） | 上限（100人が24時間） |
|---|---|---|---|
| Workers Paid | 月5ドル | 5.00 | 5.00 |
| 要求 | 月1,000万まで込み、超過は100万ごとに0.30ドル | 0（294万） | 2.63（1,878万） |
| CPU時間 | 月3,000万ミリ秒まで込み、超過は100万ごとに0.02ドル | 0（2,940万） | 3.16（1億8,780万） |
| D1 | 読み取り250億行、書き込み5,000万行、5GBまで込み | 0 | 0（1周期500行として43億行） |
| R2の容量 | 10GBまで無料、超過は1GBごとに0.0185ドル | 0.10（15GB） | 0.10（15GB） |
| R2の操作 | 書き込み100万回、読み取り1,000万回まで無料 | 0 | 0 |
| メール | 月3,000通まで込み、超過は1,000通ごとに0.35ドル | 0 | 0 |
| **合計** | | **約5.10** | **約10.90** |

- ほかに `vernis.cc` の更新料が年1回かかる。金額は取得時の請求で確認する
- 5,000件の作品がすべて上限の20版、5MBになると500GBになり、R2の容量は月約9.10ドルになる
- R2の単価は、2027年1月1日より前に契約していれば、2027年3月15日まで0.015ドルになる
- 検証環境は、同じ込み分の中に収まる見込み

出典: [Workers](https://developers.cloudflare.com/workers/platform/pricing/)、[D1](https://developers.cloudflare.com/d1/platform/pricing/)、[R2](https://developers.cloudflare.com/r2/pricing/)、[Email Service](https://developers.cloudflare.com/email-service/platform/pricing/)

## 配備の手順

本体の設定ファイルはWranglerでは配備できないため、Cloudflareの `cf` を使う。作品配信はWranglerで配備する。検証環境では手順6まで実行した。本番では番号ごとにオーナーの承認を得てから行う。

1. D1とR2を作り、D1のIDと作品配信のURLを `environments.json` に入れる
2. `BETTER_AUTH_SECRET` を環境ごとに作る。検証では `MAIL_ALLOWLIST` に送ってよい宛先を入れる。どちらもリポジトリの外のファイルに置き、値を画面や記録に残さない
3. 配備中のバージョンと、D1の復元点を記録する
4. 未適用のマイグレーションを、順に適用する
5. 下記の対象環境でビルドと検査を行い、成功したら本体を配備する。初回は本体のコマンドに `--secrets-file <手順2のファイル>` を付け、登録後に名前だけを確認してファイルを消す
6. 作品配信を配備する
7. 下の確認をすべて行う

### 環境別のコマンド（手順5、6）

リポジトリ直下から、対象の環境だけを1行ずつ実行する。検査に失敗したら配備しない。検査から配備完了までは、設定やソースの変更、別のビルドや同時配備を止める。

**検証**

```sh
pnpm build:staging
(cd apps/web && pnpm exec cf deploy --prebuilt --mode staging)
pnpm exec wrangler deploy --config apps/content/wrangler.jsonc --env staging
```

**本番（公開判断後のみ）**

```sh
pnpm build:live
(cd apps/web && pnpm exec cf deploy --prebuilt --mode live)
pnpm exec wrangler deploy --config apps/content/wrangler.jsonc --env live
```

- 1行目は本体の生成設定を検査し、作品配信も同じ環境で Wrangler の `deploy --dry-run` を行う。CIの `pnpm test:coverage` では一時コピーに仮の作品配信URLとD1 IDを入れて両環境を確認する。実際のURLは `https://vernis-content-<環境>.<アカウントのサブドメイン>.workers.dev` とする。
- 2行目は[Cloudflare公式の手順](https://developers.cloudflare.com/cf/projects/#deploy-a-prebuilt-build)に従い、検査済みの `apps/web/.cloudflare/output/v1/` を再ビルドせずに使う。`--mode` と記録された環境が違えば送信前に止まる。指定を省くと記録された環境をそのまま使うため、省略しない。`pnpm build` は手元・CIの確認用で、同じ出力先に手元の設定を書き出す。引数なしの `cf deploy` も手元の設定で再ビルドしうる。
- 3行目は作品配信を同じ設定から再度バンドルする。`--env` を省くと警告だけで手元のR2、本体Worker、localhostが選ばれることを dry-run で確認した。
- `cf` は1.4.0を開発用の依存に固定している。Wranglerとは別に `pnpm exec cf auth login` でログインする。

### 確認

- 実際の検証環境で、本体のD1名・IDと両WorkerのR2名を設定表と `environments.json` に照合する。作品配信の `CONTENT_RESOLVER` が `vernis-web-staging` の `ContentResolver` を参照し、本体の `CONTENT_ORIGIN` と配信URL、両者の `APP_ORIGIN` と本体URLが一致することを確認する。本番でも公開時に本番の値で照合する
- 作品を投稿し、共有URLで見られる。非公開にすると、作品配信も404になる
- 許可リストの宛先にはメールが届き、ほかの宛先には送られず失敗として記録される
- 作品配信への要求に、本体のCookieが付かない
- 日次処理が動き、結果が記録される
- 前のバージョンに戻しても、本体と作品配信がつながる

### 確認の結果（検証環境、2026-12-31〜2027-01-01）

| 項目 | 結果 |
|---|---|
| 登録、投稿、サムネイル、共有URLの閲覧、ゲストのコメントとリアクション | 合格（Chromium） |
| 作品から保存領域、Cookie、外側の画面に触れない | 合格 |
| 作品配信への要求にCookieが付かない | 合格（3要求） |
| 許可リスト外の宛先に送らず、失敗として記録する | 合格 |
| httpからhttpsへの移動、HSTS | 合格 |
| R2の公開URLが無効 | 合格 |
| 許可リストの宛先にメールが届く | 合格（オーナーが受け取り、確認済みになった） |
| 非公開にすると作品配信も404になる | 合格（ほかの作品は200のまま） |
| 日次処理が動き、結果が記録される | 04:17に完了。認証関連の件数がログで `*` と伏せられたため、項目名を変えた。次の日次処理で件数が読めるか確認する |
| 前のバージョンに戻してもつながる | 合格（本体のみ。作品配信は1バージョンだけのため未実施） |

Cloudflareが `vernis.cc` の画面にアクセス解析のスクリプトを差し込もうとし、CSPが止めている。動作への影響は見つかっていない。

### 失敗したとき

本体は `pnpm exec wrangler versions deploy <バージョンID>@100% --name vernis-web-<環境>` で戻す。切り替えの完了が表示されても、反映まで古い応答が残ることがある。戻した版だけの違いを実際の応答で確かめる。

後の手順を止める。作品配信、本体の順に、記録したバージョンへ戻す。D1を復元すると、復元点より後の投稿とコメントが失われるため、データが壊れたときだけ行う。

## 記録

| 日時 | 環境 | 内容 | 承認 | 適用したバージョン | 戻し先 |
|---|---|---|---|---|---|
| 2026-12-31 | 検証 | 初回のマイグレーション `0000_initial.sql` | オーナー | — | `00000000-00000006-00005152-672d9e3ed3fcce0dced7e613b1358b2e`（D1の復元点、空のDB） |
| 2026-12-31 | 検証 | 本体の初回配備 | オーナー | `6179965e-5aa9-4186-8b99-39ac37003ea9` | なし（初回） |
| 2026-12-31 | 検証 | 作品配信の初回配備 | オーナー | `5c642713-db03-4d8d-bb72-5cd2b41a0ea7` | なし（初回） |
| 2026-12-31 | 検証 | 本体に `MAIL_ALLOWLIST` を登録 | オーナー | `c85ea236-da59-4cb8-b23d-2617309b9ab1` | `6179965e-5aa9-4186-8b99-39ac37003ea9` |
| 2026-12-31 | 検証 | 本体にhttpsへの移動を追加（56cf0b5） | オーナー | `afc7da8a-464f-41ee-9de4-2edf04e5eb32` | `c85ea236-da59-4cb8-b23d-2617309b9ab1` |
| 2027-01-01 | 検証 | 切り戻しの訓練。本体を `c85ea236` に戻し、作品が表示されることを確かめて `afc7da8a` に戻した | オーナー | `afc7da8a-464f-41ee-9de4-2edf04e5eb32` | — |
| 2027-01-01 | 検証 | 日次処理の記録の項目名を変更（d6a1e7f） | オーナー | `37166a2d-eb3b-409e-a290-6e183cda9bfc` | `afc7da8a-464f-41ee-9de4-2edf04e5eb32` |
| 2027-01-01 | 検証 | 作品が開いた窓からの画面移動を防止（70b9966） | オーナー（検証環境への配備の承認の範囲） | `8937c288-a950-40c0-a5bb-a91111a42a4b` | `37166a2d-eb3b-409e-a290-6e183cda9bfc` |
| 2027-01-01 | 検証 | 利用規約、プライバシーポリシー、問い合わせ先を追加（2accce1） | オーナー（検証環境への配備の承認の範囲） | `b5b82c41-9d0b-413a-9710-548b97c17062` | `8937c288-a950-40c0-a5bb-a91111a42a4b` |

費用の見積もりの承認: 月約5〜11ドルの見積もりを示した上で、検証環境の作成と配備をオーナーが承認（2026-12-31）
