/**
 * Vernis MVP 型定義
 *
 * 作成日: 2026-12-30
 * 関連設計: architecture.md
 * 配置先: packages/shared（API境界の型はZodスキーマから導出する）
 *
 * 信頼性レベル: 🔵 要件・合意済み / 🟡 妥当な推測 / 🔴 根拠のない推測
 */

// ---------- 上限値 ----------

export const LIMITS = {
  htmlBytes: 5_242_880, // 🔵 REQ-106
  activeVersionsPerWork: 20, // 🔵 REQ-410
  activeInvitationsPerUser: 5, // 🔵 REQ-104
  invitationDays: 30, // 🔵 REQ-105
  titleChars: 100, // 🟡 REQ-023
  nameChars: 30, // 🟡 REQ-004, REQ-051
  commentChars: 1000, // 🟡 REQ-053
  passwordMinChars: 8, // 🟡 REQ-003
  passwordMaxChars: 128, // 🟡 REQ-003
  guestCommentsPerMinute: 5, // 🟡 NFR-104
  feedRefreshMs: 30_000, // 🔵 REQ-042
} as const;

/** 🟡 REQ-003 */
export const USERNAME_PATTERN = /^[A-Za-z0-9_-]{3,30}$/;

/** 🔵 REQ-060 */
export const REACTIONS = {
  like: "👍",
  love: "❤️",
  fire: "🔥",
  laugh: "😂",
  think: "🤔",
  eyes: "👀",
} as const;
export type ReactionKey = keyof typeof REACTIONS;

// ---------- 共通 ----------

/** 🟡 UTCのISO 8601文字列 */
export type IsoDateTime = string;

/** 🟡 */
export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN_ORIGIN"
  | "NOT_FOUND"
  | "INVITATION_INVALID"
  | "INVITATION_LIMIT"
  | "USERNAME_TAKEN"
  | "EMAIL_TAKEN"
  | "FILE_TOO_LARGE"
  | "FILE_EMPTY"
  | "FILE_NOT_HTML"
  | "VERSION_LIMIT"
  | "LAST_VERSION"
  | "VERSION_DELETED"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

/** 🟡 */
export interface ApiError {
  error: {
    code: ErrorCode;
    message: string;
    fields?: Record<string, string>;
  };
}

/** 🟡 */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

// ---------- 登録・招待 ----------

/** 🔵 REQ-001〜005 */
export interface SignupRequest {
  invitationCode: string;
  username: string;
  password: string;
  displayName: string;
  email: string;
}

/** 🟡 REQ-012 */
export type InvitationStatus = "unused" | "used" | "revoked" | "expired";

/** 🔵 REQ-012 */
export interface Invitation {
  id: string;
  codeHint: string;
  status: InvitationStatus;
  createdAt: IsoDateTime;
  expiresAt: IsoDateTime;
}

/** 🟡 REQ-010 codeはこの応答でだけ返す */
export interface CreatedInvitation extends Invitation {
  code: string;
}

// ---------- 作品（所有者向け） ----------

/** 🔵 REQ-030〜033 */
export interface OwnedVersion {
  versionNo: number;
  byteSize: number;
  createdAt: IsoDateTime;
  deleted: boolean;
}

/** 🟡 REQ-022 */
export interface OwnedWork {
  id: string;
  shareUrl: string;
  title: string;
  latestVersionNo: number;
  contentUrl: string | null;
  commentCount: number;
  reactionCount: number;
  hidden: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

/** 🟡 */
export interface OwnedWorkDetail extends OwnedWork {
  versions: OwnedVersion[];
}

// ---------- 作品（閲覧者向け） ----------

/** 🔵 REQ-031 contentUrlは作品ドメインのURL */
export interface SharedVersion {
  versionNo: number;
  contentUrl: string;
  createdAt: IsoDateTime;
}

/** 🔵 REQ-040 */
export interface SharedWork {
  title: string;
  ownerName: string;
  isOwner: boolean;
  latestVersionNo: number;
  versions: SharedVersion[];
}

/** 🔵 REQ-061 */
export interface ReactionSummary {
  key: ReactionKey;
  count: number;
  reacted: boolean;
}

/** 🔵 REQ-032, REQ-050〜055 */
export interface Comment {
  id: string;
  authorName: string;
  body: string;
  versionNo: number;
  versionDeleted: boolean;
  createdAt: IsoDateTime;
  canDelete: boolean;
}

/** 🔵 REQ-051, REQ-109 guestNameはゲストの場合だけ必須 */
export interface CreateCommentRequest {
  body: string;
  versionNo: number;
  guestName?: string;
}

// ---------- 内部の境界 ----------

/** 🟡 コメントやリアクションの主体 */
export type Actor =
  | { kind: "user"; userId: string; displayName: string }
  | { kind: "guest"; guestHash: string };

/** 🔵 メール送信サービスを差し替えるための境界 */
export interface Mailer {
  send(message: { to: string; subject: string; text: string; html: string }): Promise<void>;
}

/** 🟡 本体Workerが作品配信Workerへ公開するRPC。配信できない場合はnull */
export interface ContentResolver {
  resolve(contentKey: string): Promise<{ objectKey: string } | null>;
}
