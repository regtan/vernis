-- Vernis MVP データベーススキーマ（Cloudflare D1 / SQLite）
--
-- 作成日: 2026-12-30
-- 関連設計: architecture.md
-- 信頼性レベル: 🔵 要件・合意済み / 🟡 妥当な推測 / 🔴 根拠のない推測
--
-- 時刻は INTEGER（UNIXミリ秒）。D1では外部キー制約が有効である前提とする。
-- 実装時の正はDrizzleのスキーマ定義とし、本書はその設計図とする。

-- ========================================
-- 認証（Better Authが管理）
-- ========================================
-- 🟡 Better AuthのCLIが生成する定義を正とする。以下は参照関係を示すための想定。

CREATE TABLE user (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,                          -- 🔵 REQ-004 表示名
    email TEXT NOT NULL UNIQUE,                  -- 🔵 REQ-005
    email_verified INTEGER NOT NULL DEFAULT 0,   -- 🔵 REQ-005, REQ-112
    image TEXT,
    username TEXT UNIQUE,                        -- 🔵 REQ-002 小文字に正規化したID
    display_username TEXT,                       -- 🟡 入力時の表記
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE session (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX idx_session_user ON session(user_id);

CREATE TABLE account (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    access_token TEXT,
    refresh_token TEXT,
    id_token TEXT,
    access_token_expires_at INTEGER,
    refresh_token_expires_at INTEGER,
    scope TEXT,
    password TEXT,                               -- 🟡 NFR-102 scryptのハッシュ
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX idx_account_user ON account(user_id);

CREATE TABLE verification (
    id TEXT PRIMARY KEY,
    identifier TEXT NOT NULL,
    value TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX idx_verification_identifier ON verification(identifier);

CREATE TABLE rate_limit (                        -- 🟡 NFR-103 認証の試行回数
    id TEXT PRIMARY KEY,
    key TEXT NOT NULL UNIQUE,
    count INTEGER NOT NULL,
    last_request INTEGER NOT NULL
);

-- ========================================
-- 招待コード 🔵 REQ-001, REQ-010〜013, REQ-104, REQ-105
-- ========================================
-- コード本体は発行時に1回だけ表示し、DBにはSHA-256だけを保存する。
CREATE TABLE invitation (
    id TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL UNIQUE,              -- 🟡 NFR-105
    code_hint TEXT NOT NULL,                     -- 🟡 一覧で見分けるための末尾4文字
    issued_by TEXT REFERENCES user(id) ON DELETE SET NULL, -- 🟡 NULLは運営者が発行
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,                 -- 🔵 発行から30日
    used_at INTEGER,                             -- 🔵 登録処理の開始時に先に埋める
    used_by TEXT REFERENCES user(id) ON DELETE SET NULL,
    revoked_at INTEGER
);
CREATE INDEX idx_invitation_issuer ON invitation(issued_by, created_at);

-- ========================================
-- 作品と版 🔵 REQ-020〜033
-- ========================================
CREATE TABLE work (
    id TEXT PRIMARY KEY,
    share_id TEXT NOT NULL UNIQUE,               -- 🟡 NFR-105 共有URL用のランダム値
    owner_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100), -- 🟡 REQ-023
    next_version_no INTEGER NOT NULL DEFAULT 2,  -- 🟡 番号を再利用しないための採番
    hidden_at INTEGER,                           -- 🟡 REQ-409 運営者による非公開
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX idx_work_owner ON work(owner_id, created_at);

-- 版の削除は行を残し、削除済みと表示できるようにする（REQ-203）。
CREATE TABLE work_version (
    id TEXT PRIMARY KEY,
    work_id TEXT NOT NULL REFERENCES work(id) ON DELETE CASCADE,
    version_no INTEGER NOT NULL CHECK (version_no >= 1),
    content_key TEXT NOT NULL UNIQUE,            -- 🟡 作品ドメインのURLとR2のキーに使うランダム値
    byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 5242880), -- 🔵 REQ-106
    created_at INTEGER NOT NULL,
    deleted_at INTEGER,
    UNIQUE (work_id, version_no)
);

-- ========================================
-- コメント 🔵 REQ-050〜055, REQ-032
-- ========================================
-- 将来の位置指定コメントは、NULLを許す列または別テーブルの追加で対応できる（REQ-408）。
CREATE TABLE comment (
    id TEXT PRIMARY KEY,
    work_id TEXT NOT NULL,
    version_no INTEGER NOT NULL,                 -- 🔵 REQ-032 投稿時に表示していた版
    user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
    guest_hash TEXT,                             -- 🟡 ゲストIDのSHA-256
    author_name TEXT NOT NULL CHECK (length(author_name) BETWEEN 1 AND 30),
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
    created_at INTEGER NOT NULL,
    CHECK (user_id IS NULL OR guest_hash IS NULL),
    FOREIGN KEY (work_id, version_no) REFERENCES work_version(work_id, version_no) ON DELETE CASCADE
);
CREATE INDEX idx_comment_work ON comment(work_id, created_at, id);
CREATE INDEX idx_comment_guest ON comment(guest_hash, created_at);

-- ========================================
-- リアクション 🔵 REQ-060, REQ-061
-- ========================================
CREATE TABLE reaction (
    work_id TEXT NOT NULL REFERENCES work(id) ON DELETE CASCADE,
    actor_key TEXT NOT NULL,                     -- 🟡 'u:<user_id>' または 'g:<guest_hash>'
    emoji TEXT NOT NULL CHECK (emoji IN ('like', 'love', 'fire', 'laugh', 'think', 'eyes')),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (work_id, actor_key, emoji)      -- 🟡 EDGE-005 連打しても1件
) WITHOUT ROWID;
