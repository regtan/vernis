# Vernis MVP アーキテクチャ設計

**作成日**: 2026-12-30
**関連要件定義**: [requirements.md](../../spec/vernis-mvp/requirements.md)
**ヒアリング記録**: [design-interview.md](design-interview.md)

**信頼性レベル**: 🔵 要件・合意済み / 🟡 妥当な推測 / 🔴 根拠のない推測

## システム概要 🔵

画面とAPIを提供する「本体Worker」と、アップロードされたHTMLだけを配信する「作品配信Worker」の2つで構成する。信頼できないHTMLを、ログイン情報を扱う本体から切り離すことを最優先とする。

```mermaid
flowchart LR
    B[ブラウザ]
    subgraph main[本体ドメイン]
        W[本体Worker<br/>React + Hono + Better Auth]
    end
    subgraph content[作品ドメイン]
        C[作品配信Worker]
    end
    D[(D1)]
    R[(R2 非公開)]
    M[Email Sending]
    B -->|画面・API| W
    B -->|iframe、Cookieなし| C
    W --> D
    W --> R
    W --> M
    C -->|配信可否をRPCで確認| W
    C -->|読み取り| R
```

## 構成要素

### 本体Worker 🔵

- **画面**: React、TanStack Router / Query、Tailwind CSS。静的ファイルとして配信する
- **API**: Hono。入力はZodで検証し、画面と型を共有する
- **認証**: Better Auth 1.7 + `username` プラグイン
- **DB**: Drizzle経由でD1に接続する

### 作品配信Worker 🔵

- `GET /v/:contentKey` だけを提供する
- 認証情報とD1の接続を持たない。本体Workerの `ContentResolver` をService Binding経由で呼び、配信可否を確認する
- R2からHTMLを読み取り、隔離用のヘッダーを付けて返す

### メール 🔵

- `Mailer` インターフェースを介して送信する。本番はCloudflare Email Sending、ローカルとテストは送信内容を記録する実装を使う
- 用途は、確認メール、メールアドレスの変更確認、パスワード再設定の3つ
- 送信は応答後に行い、失敗しても登録を取り消さない

## 認証の設計

### Better Authの設定 🟡

| 設定 | 値 | 理由 |
|---|---|---|
| `emailAndPassword.enabled` | `true` | 登録とパスワード管理に必要 |
| `emailAndPassword.requireEmailVerification` | `false` | 未確認でも利用を許可（REQ-112） |
| `emailAndPassword.autoSignIn` | `true` | 登録後にログイン状態にし、メールアドレスの重複をエラーとして受け取る |
| `emailAndPassword.revokeSessionsOnPasswordReset` | `true` | REQ-102 |
| `emailVerification.sendOnSignUp` | `true` | REQ-005 |
| `user.changeEmail.enabled` | `true` | REQ-008 |
| `username` の文字種 | 英数字、`_`、`-` | 標準では `-` が使えず `.` が使えるため、独自の検証に置き換える |
| `username.immutableUsername` | `true` | MVPではIDの変更を提供しない |
| `rateLimit.storage` | `database` | Workersのメモリは実行環境ごとに分かれるため |
| `advanced.ipAddress.ipAddressHeaders` | `cf-connecting-ip` | 利用者が偽装できる `x-forwarded-for` を使わない |
| `advanced.backgroundTasks` | `waitUntil` | 応答時間からメールアドレスの登録有無を推測されにくくする |
| Drizzleアダプターの `transaction` | 無効 | D1が対話型トランザクションに対応しないため |

`/change-email` の標準処理は現在のパスワードを検証しないため、`hooks.before` で本文から `currentPassword` を取り除き、セッションを確認する。長さと型を検証してから、`internalAdapter.findCredentialAccount` で本人のハッシュを取得し、`ctx.context.password.verify` で照合する。パスワードはログにも応答にも含めない。照合後の宛先確認と送信は標準処理に任せる（REQ-008）。

`sendResetPassword` の処理では、メールアドレスが未確認なら送信せずに終了する（REQ-112）。画面には、確認済みのアドレスにだけ届くことを常に表示する。

### 招待コード 🔵

- Better Authの登録用エンドポイントを外部に公開せず、独自の `/api/v1/signup` を唯一の入口とする
- `auth.api` を直接呼ぶとBetter AuthのOrigin確認と回数制限が働かないため、`/api/v1/signup` で両方を実装する
- 登録の成否はHTTPステータスだけで判断せず、作成された利用者のIDを確認してから招待コードに記録する
- 運営者は `pnpm ops invite:create` で発行する

## 作品の隔離

### iframe 🔵

Dropsのサムネイルは配信URLを1280×800のiframeで遅延読み込みし、CSSで枠幅に縮小する。操作と読み上げの対象から外し、`sandbox="allow-scripts"` のみ許可する。枠のクリックはタイトルと同じ編集リンクで受ける。

共有画面では次の設定を使う。

```html
<iframe
  sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"
  referrerpolicy="no-referrer"
  title="作品のタイトル"
></iframe>
```

`allow-same-origin` と `allow-top-navigation` 系は付けない。カメラや位置情報などの権限も与えない。

### 作品配信の応答ヘッダー 🟡

| ヘッダー | 値 | 目的 |
|---|---|---|
| `Content-Security-Policy` | `sandbox`（iframeと同じ許可）と `frame-ancestors <本体ドメイン>` | 直接開かれても隔離し、他サイトへの埋め込みを防ぐ |
| `Content-Type` | `text/html; charset=utf-8` | 文字コードを固定 |
| `X-Content-Type-Options` | `nosniff` | 種類の誤判定を防ぐ |
| `Referrer-Policy` | `no-referrer` | URLを外部に漏らさない |
| `X-Robots-Tag` | `noindex, nofollow` | 検索エンジンへの登録を防ぐ |
| `Cache-Control` | `private, no-store` | 削除と非公開をすぐに反映する |

### 残るリスク 🟡

- 作品配信に使う `workers.dev` は、組織のネットワークなどで遮断されることがある。その場合、作品だけが表示されない。`CONTENT_ORIGIN` を差し替えれば独自ドメインに移せる（オーナー了承 2026-12-30）
- 作品から外部サイトへの通信は許可するため、偽の入力画面による情報の詐取は技術的に防ぎきれない。招待制、運営者による非公開、「投稿者が作った内容」であることの表示で抑える
- URLを知る人は誰でも閲覧できる。機密情報の共有には使わないよう、アップロード画面に表示する

## 本体のセキュリティ 🟡

- `APP_ORIGIN` がHTTPSなら、HTTPのGET・HEADは同じパスとクエリで `APP_ORIGIN` へ308転送し、それ以外は本文を読まず403で拒否する。HTTPS応答には `Strict-Transport-Security: max-age=2592000` を付ける
- 本体の全応答に `X-Content-Type-Options: nosniff` を付ける。認証を含むAPIの全応答に `Cache-Control: private, no-store` を付け、画面ファイルのキャッシュ設定は維持する
- 認証を含むAPIの本文はHonoの `bodyLimit` で64KB（65,536バイト）までとする。作品投稿と版追加のPOSTだけは項目ごとに制限し、`file`・`title` の重複はヘッダーを読んだ時点で拒否する
- IP単位の回数制限はBetter Authと同じ `normalizeIP` でIPv6を先頭64ビットにまとめ、IPv4射影アドレスはIPv4として扱う
- パスワード変更時はサーバーで `revokeOtherSessions` を常に有効にする。Better Authが旧セッションを削除してからパスワードを更新する間の発行分も、更新後に今回の新セッションだけを残して削除する。再設定時は更新後に全セッションを再度削除する
- パスワード変更・再設定の成功時は対象利用者の未使用の再設定リンクをすべて失効させる。現在のパスワードの誤りなどで変更を拒否した場合はセッションとリンクを維持する
- コメント、名前、タイトルはReactの通常の描画で表示し、HTMLとして挿入しない
- CSPで読み込み元を本体に限定し、`frame-src` には作品ドメインだけを許可する。本体は `frame-ancestors 'none'; base-uri 'none'; form-action 'self'` とする
- 本体の全応答に `Cross-Origin-Opener-Policy: same-origin` を付け、作品が開いた別サイトの窓から `opener` 経由で本体を移動できないようにする。作品側では `window.open` の戻り値は `null` になるが、窓は開く
- `Referrer-Policy: same-origin` とし、共有URLを外部サイトに渡さない
- 作品ページとそのAPIに `X-Robots-Tag: noindex, nofollow` を付ける
- 所有者の確認は、すべての変更用SQLの条件にも含める
- 閲覧者向けAPIの応答に、メールアドレス、利用者ID、ゲストIDを含めない

## データ整合性 🟡

D1では処理の途中で判断を挟むトランザクションを使えない。上限や状態の確認は、更新と同じSQL文または `batch` にまとめる。

| 処理 | 方法 |
|---|---|
| 招待コードの使用 | 未使用、未取消、期限内を条件に更新し、更新件数が1なら成功 |
| 招待コードの発行 | 有効な未使用コードが5個未満の場合だけ登録 |
| 版の追加 | 有効な版が20個未満の場合だけ登録し、同じ `batch` で次の番号を進める |
| 版の削除 | 有効な版が2個以上ある場合だけ削除済みにする |
| ゲストのコメント | 直近1分の件数が5件未満の場合だけ登録 |
| リアクション | 作品、主体、絵文字の組を主キーにする |

## 画面 🟡

| パス | 内容 | ログイン |
|---|---|---|
| `/` | サービス紹介 | 不要 |
| `/signup`、`/login` | 登録、ログイン | 不要 |
| `/forgot-password`、`/reset-password` | パスワードの再設定 | 不要 |
| `/works` | 自分の作品一覧 | 必要 |
| `/works/new` | アップロード | 必要 |
| `/works/:id` | タイトル、版、削除の管理 | 必要 |
| `/invitations` | 招待コードの発行と一覧 | 必要 |
| `/settings` | パスワードとメールアドレス | 必要 |
| `/w/:shareId` | 作品、コメント、リアクション | 不要 |

サーバーのデータはTanStack Queryで管理し、入力中の値は各画面で持つ。全体の状態管理ライブラリは追加しない。

## ディレクトリ構造 🟡

```
./
├── apps/
│   ├── web/
│   │   ├── src/client/        # 画面
│   │   ├── src/server/
│   │   │   ├── routes/        # Honoのルート
│   │   │   ├── services/      # 招待、作品、コメントなどの処理
│   │   │   ├── db/            # Drizzleのスキーマと問い合わせ
│   │   │   ├── auth/          # Better Authの設定
│   │   │   ├── mail/          # Mailerの実装
│   │   │   └── scheduled/     # 日次処理
│   │   ├── migrations/
│   │   └── wrangler.jsonc
│   └── content/               # 作品配信Worker
├── packages/shared/           # 型、検証、上限値
├── scripts/ops/               # 運営者用コマンド
└── e2e/
```

## 非機能要件

### パフォーマンスと規模 🔵

- 想定は投稿者100人、作品数千件、同時100人
- 100人が作品ページを開き続けた場合、30秒ごとの再取得（コメントとリアクションの2件）は毎秒約7リクエストになる
- 作品の読み込みを待たずに、本体の操作部分を表示する

### 運用費 🟡

| 項目 | 見込み |
|---|---|
| Workers Paid | 月額5ドルから |
| D1、メール | 想定規模では有料プランの込み分に収まる見込み。メールは月3,000通まで |
| R2 | 月10GBまで無料。平均1MBなら約1万版に相当 |
| 本体のドメイン | 別途、年額。作品配信は `workers.dev` を使うため費用なし |

常に100人が開き続ける場合の再取得は月約1,700万リクエストで、込み分の1,000万を超える。超過は100万件ごとに0.30ドルのため、追加は月約2ドルとなる。

### 監視と復旧 🟡

- Workers Logsにエラーを記録する。パスワード、招待コード、再設定用トークン、コメント本文は記録しない
- D1はTime Travel（有料プランで30日）で復元できる。R2の削除は元に戻せない

## 横断的な要件への対応

| 要件 | 対応 |
|---|---|
| REQ-041 🔵 | `/w/:shareId` はViewerからLayoutのヘッダーにタイトル、投稿者名、rev選択をポータルで差し込む。sm未満ではタイトルと投稿者名を縦に並べ、注意書きの前半は読み上げ専用にする。注意書きの下で全幅のDropに残りの高さを割り当てる。右下にコメント件数付きの丸いボタンを固定する。開くとボタンを隠し、Dropの下にパネルを置く。上端にリアクションと閉じるボタンを固定し、その下だけスクロールする。スクロール領域の先頭でタイトルと投稿者名を全文表示する。高さの上限は48dvh、sm未満は60dvh。Dropの最小高16remを確保できない場合はページもスクロールする。閉じてもパネルをマウントしたまま取得を続ける |
| REQ-042 🔵 | タブの表示中はパネルの開閉にかかわらず30秒ごとに再取得し、タブ復帰時にも取得する。パネルを閉じると一覧が隠れ、右下の件数は更新される |
| REQ-050 🔵 | ゲスト名（12rem）、可変幅の本文、投稿ボタンを上端でそろえ、sm未満は名前だけ上段に移す。ログイン時は表示名を本文の説明に含める。本文は `field-sizing: content` で1〜5行に伸縮し、非対応時は手動で広げる。入力エラーは各欄の下、送信結果は段の下に置く。続く全幅の一覧は名前・rev・日時・削除操作を先に、本文を次の段に表示する |
| REQ-043 🔵 | コメントボタンの12px上に右端をそろえて直径56pxのシェアボタンを置く。現在のオリジンと `/w/:shareId` を連結し、`CopyUrl` と共通の `useCopyUrl` でコピーと失敗時のURL選択を行う。パネルを開くとシェアボタンをアンマウントし、成功案内のタイマーを解除する |
| REQ-202 🟡 | 過去の版を表示中は、作品の上に版番号と「最新のrevを見る」を表示する |
| REQ-301 🟡 | ゲスト名を本体ドメインの `localStorage` に保存し、次回の初期値にする |
| REQ-405 🔵 | 「構成要素」のとおり、指定の技術で構築する |
| REQ-407 🟡 | `/works/new` と版の追加画面に、使えない機能と機密情報についての注意を常に表示する |
| NFR-001 🟡 | 画面をルート単位で分割し、作品ページで管理画面のコードを読み込まない |
| NFR-002、NFR-301 🔵 | 「パフォーマンスと規模」「運用費」の試算による |
| NFR-101、NFR-107、NFR-108 🟡 | 「本体のセキュリティ」による |
| NFR-106 🟡 | 本体は独自ドメイン、作品配信は `workers.dev` に置いてサイトを分け、Cookieに `Domain` を指定しない |
| NFR-201 🟡 | 幅375pxを基準に作り、Playwrightのモバイル設定で確認する |
| NFR-202 🟡 | 文言は日本語とし、APIのエラーコードを画面側で日本語に変換する |
| NFR-203 🟡 | PlaywrightのChromium、Firefox、WebKitで確認し、公開前に実際のSafariとEdgeでも確認する |
| NFR-204 🟡 | 標準のHTML要素を優先し、自動検査とキーボード操作で確認する |
| EDGE-004 🟡 | 30秒ごとの再取得と操作時の `404`・`VERSION_DELETED` で検知し、案内を表示する |
| EDGE-101〜104 🟡 | `packages/shared` の上限値と検証を画面とAPIで共有する。文字数はUnicodeのコードポイントで数え、前後の空白を除いて判定する |

## 環境と秘密情報 🟡

| 名前 | 種類 | 用途 |
|---|---|---|
| `BETTER_AUTH_SECRET` | secret | 認証の署名 |
| `APP_ORIGIN` | 変数 | 本体のURL |
| `CONTENT_ORIGIN` | 変数 | 作品ドメインのURL |
| `MAIL_FROM` | 変数 | 送信元アドレス |
| `DB`、`WORKS_BUCKET`、`EMAIL` | binding | D1、R2、メール |

ローカルでは本体と作品配信を別のポートで動かす。Cookieはポートを区別しないため、Cookieの分離は別ドメインの検証環境で確認する。

## 実装時に最初に確認すること 🟡

1. Workers上でのBetter Authの登録とログイン、scryptのCPU時間
2. `disabledPaths` で閉じた登録処理を、サーバー内部から呼び出せること
3. Better Auth 1.7とHono 5、Drizzle、TypeScript 7の組み合わせ
4. Service Bindingを含む2つのWorkerのローカル実行とテスト

1〜3は2026-12-30に成立を確認した（[検証結果](auth-spike.md)）。4はTASK-0003で確認する。

## 関連文書

- **データフロー**: [dataflow.md](dataflow.md)
- **型定義**: [interfaces.ts](interfaces.ts)
- **DBスキーマ**: [database-schema.sql](database-schema.sql)
- **API仕様**: [api-endpoints.md](api-endpoints.md)
