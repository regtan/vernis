import type { ErrorCode } from "@vernis/shared";
import { ApiFailure, AuthFailure, UncertainFailure } from "./api";

const messages: Record<ErrorCode, string> = {
  VALIDATION_ERROR: "入力内容を確認してください。",
  UNAUTHENTICATED: "ログインしてください。",
  FORBIDDEN_ORIGIN:
    "この画面からは操作できません。ページを読み込み直してください。",
  NOT_FOUND: "見つかりませんでした。",
  INVITATION_INVALID:
    "この招待コードは使えません。コードと有効期限を確認してください。",
  INVITATION_LIMIT:
    "未使用の招待コードが上限に達しています。不要なコードを取り消してください。",
  USERNAME_TAKEN: "このIDはすでに使われています。",
  EMAIL_TAKEN: "このメールアドレスはすでに登録されています。",
  FILE_TOO_LARGE: "ファイルが大きすぎます。5MB以下にしてください。",
  FILE_EMPTY: "ファイルの中身が空です。",
  FILE_NOT_HTML:
    "HTMLファイルとして読み取れません。UTF-8のHTMLファイルを選んでください。",
  VERSION_LIMIT:
    "revが上限の20個に達しています。不要なrevを削除してから追加してください。",
  LAST_VERSION:
    "最後のrevは削除できません。公開をやめるには、Dropを削除してください。",
  VERSION_DELETED: "このrevは削除されました。最新のrevを表示してください。",
  RATE_LIMITED:
    "操作の回数が上限に達しました。しばらく待ってからお試しください。",
  INTERNAL_ERROR: "処理できませんでした。時間をおいて再度お試しください。",
};

const wrongLogin = "IDまたはパスワードが違います。";
const authMessages: Record<string, string> = {
  INVALID_USERNAME_OR_PASSWORD: wrongLogin,
  INVALID_USERNAME: wrongLogin,
  USERNAME_TOO_SHORT: wrongLogin,
  USERNAME_TOO_LONG: wrongLogin,
  INVALID_PASSWORD: "現在のパスワードが違います。",
};

export function errorMessage(error: unknown): string {
  if (error instanceof AuthFailure)
    return authMessages[error.code] ?? messages.INTERNAL_ERROR;
  if (error instanceof ApiFailure)
    return error.code === "RATE_LIMITED" && error.retryAfter
      ? `操作の回数が上限に達しました。${error.retryAfter}秒ほど待ってからお試しください。`
      : messages[error.code];
  if (error instanceof UncertainFailure) return error.message;
  return "通信できませんでした。接続を確認して、再度お試しください。";
}

/** 項目ごとの理由。該当する入力欄の近くに表示する */
export function fieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiFailure ? (error.fields ?? {}) : {};
}
