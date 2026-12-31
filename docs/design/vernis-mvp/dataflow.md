# Vernis MVP データフロー図

**作成日**: 2026-12-30
**関連アーキテクチャ**: [architecture.md](architecture.md)
**関連要件定義**: [requirements.md](../../spec/vernis-mvp/requirements.md)

**信頼性レベル**: 🔵 要件・合意済み / 🟡 妥当な推測 / 🔴 根拠のない推測

## 登録 🔵

**関連要件**: REQ-001〜005, REQ-103, EDGE-002, EDGE-006

```mermaid
sequenceDiagram
    participant U as 招待された人
    participant W as 本体Worker
    participant D as D1
    participant A as Better Auth
    participant M as Mailer
    U->>W: POST /api/v1/signup
    W->>W: Origin、回数制限、入力を確認
    W->>D: 招待コードの有効性を確認
    W->>D: IDとメールアドレスの重複を確認
    W->>D: 招待コードを使用済みにする（条件付き更新）
    alt 更新が0件
        W-->>U: INVITATION_INVALID
    else 更新が1件
        W->>A: 利用者を作成
        A->>D: user、account、sessionを保存
        A-)M: 確認メール（応答後に送信）
        W->>D: 招待コードに利用者を記録
        W-->>U: 201 + セッションCookie
    end
```

招待コードは、利用者の作成より**先に**使用済みにする。同時に登録されても、条件付き更新に成功するのは1人だけになる。

作成に失敗した場合は、該当する利用者が残っていないことを確認してから未使用へ戻す。途中でWorkerが停止した場合は使用済みのまま残るが、二重登録は起きない。その場合は招待コードを再発行する。

## パスワードの再設定 🔵

**関連要件**: REQ-101, REQ-102, REQ-112

```mermaid
sequenceDiagram
    participant U as 投稿者
    participant A as Better Auth
    participant D as D1
    participant M as Mailer
    U->>A: メールアドレスを送信
    A->>D: 利用者を検索
    A-->>U: 常に同じ応答
    opt 登録済みかつ確認済み
        A-)M: 期限付きリンクを送信
    end
    U->>A: リンクのトークンと新しいパスワード
    A->>D: トークンを確認し、パスワードを更新
    A->>D: 既存のセッションをすべて削除
    A-->>U: 完了。改めてログイン
```

## 作品の投稿と版の追加 🔵

**関連要件**: REQ-020, REQ-030, REQ-106, REQ-107, REQ-410, EDGE-001

```mermaid
sequenceDiagram
    participant U as 投稿者
    participant W as 本体Worker
    participant R as R2
    participant D as D1
    U->>W: HTMLファイル
    W->>W: サイズ、文字コード、HTMLかを確認
    W->>R: ランダムなキーで保存
    alt 保存に失敗
        W-->>U: エラー
    else 保存に成功
        W->>D: 作品または版をbatchで登録
        alt 登録に失敗または上限到達
            W->>R: 保存したHTMLを削除
            W-->>U: エラー
        else 登録に成功
            W-->>U: 201 + 共有URL
        end
    end
```

R2、D1の順に書くため、失敗しても利用者から不完全な作品は見えない。削除できずに残ったR2のファイルは、日次処理で回収する。

## 作品の閲覧 🔵

**関連要件**: REQ-031, REQ-040, REQ-201, REQ-401〜404

```mermaid
sequenceDiagram
    participant B as ブラウザ
    participant W as 本体Worker
    participant C as 作品配信Worker
    participant R as R2
    B->>W: 共有URLを開く
    W-->>B: 画面
    B->>W: 作品の情報、コメント、リアクション
    W-->>B: 版ごとのcontentUrlなど
    B->>C: iframeでcontentUrlを開く（Cookieなし）
    C->>W: 配信可否をRPCで確認
    alt 配信できる
        C->>R: HTMLを取得
        C-->>B: HTML + CSP sandbox
    else 削除済み、非公開、不明
        C-->>B: 404
    end
```

## コメントとリアクション 🔵

**関連要件**: REQ-042, REQ-050〜061, REQ-108, EDGE-003, EDGE-005

```mermaid
sequenceDiagram
    participant B as ブラウザ
    participant W as 本体Worker
    participant D as D1
    B->>W: コメントを送信、または絵文字を押す
    W->>W: Origin、回数制限、入力を確認
    opt 初めて反応するゲスト
        W->>W: ゲストIDを発行
    end
    W->>D: 条件付きで登録または削除
    W-->>B: 最新の結果
    loop 画面の表示中、30秒ごと
        B->>W: コメントとリアクションを再取得
        W-->>B: 最新の一覧と件数
    end
```

- 送信に失敗したコメントは入力欄に残す
- リアクションは画面へ先に反映し、失敗したら元へ戻す
- タブが非表示の間は再取得を止める

## 削除 🟡

**関連要件**: REQ-024, REQ-033, REQ-054, REQ-055, REQ-110, REQ-111

1. D1を先に更新する。この時点で作品配信Workerは `404` を返す
2. 応答後にR2のHTMLを削除する
3. R2の削除に失敗したファイルは、日次処理で回収する

版の削除では、残りの有効な版が2つ以上あることを同じSQL文の中で確認する。

## 日次処理 🟡

- D1に有効な版がなく、作成から24時間以上たったR2のファイルを削除する
- 期限切れのセッションと確認用トークン、古い回数制限の記録を削除する

## エラー処理 🟡

| 種類 | 画面の動作 |
|---|---|
| 入力エラー | 該当する項目の近くに理由を表示 |
| 未ログイン | ログイン画面へ移動し、完了後に元の画面へ戻る |
| 作品が存在しない | 「Dropが見つかりません」と表示 |
| 表示中の版が削除された | その旨を表示し、最新の版への移動を案内 |
| 回数制限 | 時間をおくよう案内 |
| サーバーエラー | 再試行を案内。詳細はログにだけ記録 |
