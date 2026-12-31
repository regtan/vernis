# Vernis MVP API エンドポイント仕様

**作成日**: 2026-12-30
**関連設計**: [architecture.md](architecture.md)
**関連要件定義**: [requirements.md](../../spec/vernis-mvp/requirements.md)

**信頼性レベル**: 🔵 要件・合意済み / 🟡 妥当な推測 / 🔴 根拠のない推測

## 共通仕様

### 形式 🟡

- 独自APIは `/api/v1`、認証は `/api/auth`（Better Auth）に置く
- 成功時は対象のデータをそのまま返し、内容がなければ `204` を返す
- 失敗時は `ApiError`（[interfaces.ts](interfaces.ts)）を返す
- 一覧は `cursor` と `limit`（初期値50、最大100）を受け取り、`Page<T>` を返す

### 認証とゲスト識別 🟡

- 投稿者: Better AuthのセッションCookie（`HttpOnly`、`Secure`、`SameSite=Lax`）
- ゲスト: `__Host-vernis_guest` Cookie。128ビット以上の乱数を、最初のコメントまたはリアクション時に発行する
- 他人の作品、版、招待コードに対する操作は、存在を隠すため `404` を返す

### 不正なリクエストの防止 🟡

- 独自APIと認証の `POST`・`PATCH`・`PUT`・`DELETE` は、`Origin` が本体ドメインと一致しなければ `403 FORBIDDEN_ORIGIN` を返す
- CORSは許可しない
- 認証を含む `/api/*` の本文は65,536バイトまで。超過時は `413 VALIDATION_ERROR` を共通の `ApiError` 形式で返す
- `POST /api/v1/works` と `POST /api/v1/works/:id/versions` は本文全体の制限から除き、項目ごとの上限を適用する。`file` または `title` が重複した場合、2件目の本文を読む前に `400` を返す
- 本体の全応答に `X-Content-Type-Options: nosniff` を付け、CSPに `base-uri 'none'; form-action 'self'` を指定する。`/api/*` の成功・失敗ともに `Cache-Control: private, no-store` を付ける

### 主なステータス 🟡

| ステータス | 用途 |
|---|---|
| 400 | 入力エラー |
| 401 | 未ログイン |
| 403 | Origin不一致 |
| 404 | 存在しない、削除済み、非公開、所有者でない |
| 409 | 重複、上限到達、最後の版の削除 |
| 413 | 本文またはファイルのサイズ超過 |
| 429 | 回数制限。`Retry-After` を付ける |

## 認証（Better Auth）

### 利用するエンドポイント 🔵

| メソッド・パス | 用途 | 関連要件 |
|---|---|---|
| POST `/api/auth/sign-in/username` | IDとパスワードでログイン | REQ-002 |
| POST `/api/auth/sign-out` | ログアウト | REQ-006 |
| GET `/api/auth/get-session` | ログイン状態の取得 | REQ-002 |
| POST `/api/auth/request-password-reset` | 再設定メールの申請 | REQ-101, REQ-112 |
| POST `/api/auth/reset-password` | 新しいパスワードの設定 | REQ-101, REQ-102 |
| POST `/api/auth/change-password` | パスワードの変更 | REQ-007 |
| POST `/api/auth/change-email` | メールアドレスの変更 | REQ-008 |
| POST `/api/auth/send-verification-email` | 確認メールの再送 | REQ-008 |
| GET `/api/auth/verify-email` | 確認リンク | REQ-005 |

`/change-email` は `newEmail` と `currentPassword`（文字列）を必須とする。未ログインは401。未確認の利用者を含め、現在のパスワードの欠落・型違い・128文字超・不一致は400 `INVALID_PASSWORD` とし、送信も変更もしない。誤りもIPごとに1分3回の制限に含め、超過は429。照合成功時は変更先の登録有無にかかわらず同じ200応答を返す。確認メールの再送にパスワードは不要。

`/change-password` は `revokeOtherSessions` の省略・false指定にかかわらず、成功時に現在のブラウザに新しいセッションCookieを発行し、同じ利用者のほかのセッションをすべて失効させる。現在のパスワードが誤っていればセッションは変わらない。`/reset-password` の成功時は全端末からログアウトする。どちらも成功時に本人の未使用の再設定リンクをすべて無効にする。

### 無効にするエンドポイント 🟡

`disabledPaths` に次を指定する。

- `/sign-up/email`: 招待コードの確認を迂回させないため
- `/sign-in/email`: ログインはIDに限定するため
- `/is-username-available`: IDの登録有無を調べさせないため
- `/update-user`: MVPで使わないため

## 登録

### POST `/api/v1/signup` 🔵

**関連要件**: REQ-001〜005, REQ-103, EDGE-002, EDGE-006

- **リクエスト**: `SignupRequest`
- **成功**: `201`。セッションCookieを設定し、確認メールを送る
- **エラー**: `VALIDATION_ERROR`、`INVITATION_INVALID`、`USERNAME_TAKEN`、`EMAIL_TAKEN`、`RATE_LIMITED`
- 招待コードの有効性を最初に確認する。無効な場合は、IDやメールアドレスの登録有無を返さない

## 招待コード（要ログイン）

### GET `/api/v1/invitations` 🟡

**関連要件**: REQ-012。自分が発行した招待コードの `Page<Invitation>` を返す。

### POST `/api/v1/invitations` 🔵

**関連要件**: REQ-010, REQ-104, REQ-105。`201` と `CreatedInvitation` を返す。有効な未使用コードが5個ある場合は `409 INVITATION_LIMIT`。

### DELETE `/api/v1/invitations/:id` 🟡

**関連要件**: REQ-012。未使用のコードを取り消し、`204` を返す。

## 作品の管理（要ログイン）

### GET `/api/v1/works` 🟡

**関連要件**: REQ-022。自分の作品の `Page<OwnedWork>` を新しい順に返す。

`OwnedWork`（作成・詳細・改名を含む）の `contentUrl` は、削除されていない最大の版番号（`latestVersionNo`）の配信URL `${CONTENT_ORIGIN}/v/${contentKey}`。非公開時は `null`。

### POST `/api/v1/works` 🔵

**関連要件**: REQ-020, REQ-021, REQ-106, REQ-107, EDGE-001

- **リクエスト**: `multipart/form-data`。`file`（必須）、`title`（任意）
- **成功**: `201` と `OwnedWorkDetail`
- **エラー**: `FILE_TOO_LARGE`、`FILE_EMPTY`、`FILE_NOT_HTML`、`VALIDATION_ERROR`
- HTMLと認める条件: 拡張子が `.html` または `.htm`、UTF-8として正しい、HTMLのタグを含む

### GET `/api/v1/works/:id` 🟡

**関連要件**: REQ-022, REQ-033。`OwnedWorkDetail` を返す。

### PATCH `/api/v1/works/:id` 🟡

**関連要件**: REQ-023。`{ "title": "新しいタイトル" }` を受け取り、`OwnedWork` を返す。

### DELETE `/api/v1/works/:id` 🟡

**関連要件**: REQ-024。すべての版、コメント、リアクションを削除し、`204` を返す。

### POST `/api/v1/works/:id/versions` 🔵

**関連要件**: REQ-030, REQ-410。`multipart/form-data` の `file` を受け取り、`201` と `OwnedVersion` を返す。有効な版が20個ある場合は `409 VERSION_LIMIT`。

### DELETE `/api/v1/works/:id/versions/:versionNo` 🔵

**関連要件**: REQ-033, REQ-110, REQ-111。`204` を返す。最後の1つの場合は `409 LAST_VERSION`。

## 作品の閲覧と反応（ログイン不要）

### GET `/api/v1/shared/:shareId` 🔵

**関連要件**: REQ-031, REQ-040, REQ-201。削除されていない版を含む `SharedWork` を返す。

### GET `/api/v1/shared/:shareId/comments` 🔵

**関連要件**: REQ-032, REQ-052, REQ-203。古い順の `Page<Comment>` を返す。

### POST `/api/v1/shared/:shareId/comments` 🔵

**関連要件**: REQ-050, REQ-051, REQ-053, REQ-109, NFR-104

- **リクエスト**: `CreateCommentRequest`
- **成功**: `201` と `Comment`
- **エラー**: `VALIDATION_ERROR`、`VERSION_DELETED`（409）、`RATE_LIMITED`

### DELETE `/api/v1/shared/:shareId/comments/:commentId` 🟡

**関連要件**: REQ-054, REQ-055。作品の投稿者またはコメントした本人だけが削除でき、`204` を返す。

### GET `/api/v1/shared/:shareId/reactions` 🔵

**関連要件**: REQ-061。6種類すべての `ReactionSummary[]` を返す。

### PUT `/api/v1/shared/:shareId/reactions/:key` 🔵

**関連要件**: REQ-060, EDGE-005。リアクションを付け、最新の `ReactionSummary[]` を返す。何度呼んでも1件になる。

### DELETE `/api/v1/shared/:shareId/reactions/:key` 🟡

**関連要件**: REQ-108。リアクションを取り消し、最新の `ReactionSummary[]` を返す。

## 作品ドメイン

### GET `/v/:contentKey` 🔵

**関連要件**: REQ-401, REQ-404, REQ-201, REQ-406

- 配信可能ならHTMLを返し、削除済み・非公開・不明なら `404` を返す
- 応答ヘッダーは [architecture.md](architecture.md) の「作品の隔離」に従う
- これ以外のパスとメソッドは `404` または `405` を返す

## 回数制限 🟡

IP単位の集計ではIPv6の先頭64ビットを使う。IPv4射影アドレスは対応するIPv4と同じキーにする。

| 対象 | 単位 | 上限 | 方法 |
|---|---|---|---|
| ログイン | IPアドレス | 10秒に3回 | Better Auth（D1に記録） |
| 再設定・確認メール | IPアドレス | 1分に3回 | Better Auth（D1に記録） |
| 登録 | IPアドレス | 1分に10回 | Workers Rate Limiting |
| ゲストのコメント | ゲストID | 1分に5件 | D1の条件付き登録 |
| コメント・リアクション全体 | IPアドレス | 1分に60回 | Workers Rate Limiting |

Workers Rate Limitingは拠点ごとの概算であり、厳密な上限ではない。5件目と6件目を区別する必要があるゲストのコメントは、D1で数える。
