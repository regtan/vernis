import type { ApiError, ErrorCode } from "@vernis/shared";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { logError } from "./logger";

type ConflictCode = Extract<
  ErrorCode,
  | "INVITATION_LIMIT"
  | "USERNAME_TAKEN"
  | "EMAIL_TAKEN"
  | "VERSION_LIMIT"
  | "LAST_VERSION"
  | "VERSION_DELETED"
>;
const conflictMessages: Record<ConflictCode, string> = {
  INVITATION_LIMIT: "未使用の招待コードが上限に達しています",
  USERNAME_TAKEN: "このIDはすでに使われています",
  EMAIL_TAKEN: "このメールアドレスはすでに登録されています",
  VERSION_LIMIT:
    "revが上限の20個に達しています。不要なrevを削除してから追加してください",
  LAST_VERSION:
    "最後のrevは削除できません。公開をやめるには、Dropを削除してください",
  VERSION_DELETED: "このrevは削除されました",
};
export class Conflict extends Error {
  constructor(readonly code: ConflictCode) {
    super();
  }
}
export class FileRejected extends Error {
  constructor(
    readonly code: Extract<
      ErrorCode,
      "FILE_EMPTY" | "FILE_TOO_LARGE" | "FILE_NOT_HTML"
    >,
    message: string,
  ) {
    super(message);
  }
}
export class RateLimited extends Error {
  constructor(readonly seconds: number) {
    super();
  }
}
export function failure(
  c: Context,
  status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500,
  code: ErrorCode,
  message: string,
  fields?: Record<string, string>,
) {
  logError(c, status, code);
  return c.json(
    { error: { code, message, fields } } satisfies ApiError,
    status,
  );
}
export function handleError(error: Error, c: Context) {
  if (error instanceof z.ZodError) {
    const fields: Record<string, string> = Object.create(null);
    for (const issue of error.issues) {
      const key = issue.path.join(".") || "_root";
      fields[key] ??= "入力内容を確認してください";
    }
    return failure(
      c,
      400,
      "VALIDATION_ERROR",
      "入力内容に誤りがあります",
      fields,
    );
  }
  // 壊れたJSONなど、本文を読めないときにHonoが投げる
  if (error instanceof HTTPException && error.status === 400)
    return failure(c, 400, "VALIDATION_ERROR", "入力内容に誤りがあります");
  if (error instanceof FileRejected)
    return failure(
      c,
      error.code === "FILE_TOO_LARGE" ? 413 : 400,
      error.code,
      error.message,
    );
  if (error instanceof Conflict)
    return failure(c, 409, error.code, conflictMessages[error.code]);
  if (error instanceof RateLimited) {
    c.header("Retry-After", String(error.seconds));
    return failure(
      c,
      429,
      "RATE_LIMITED",
      "しばらく待ってから再度お試しください",
    );
  }
  return failure(c, 500, "INTERNAL_ERROR", "処理中にエラーが発生しました");
}
