import type { ErrorCode } from "@vernis/shared";
import type { Context } from "hono";
import { routePath } from "hono/route";

export function logError(
  c: Context,
  status: number,
  code: ErrorCode | "AUTH_ERROR",
) {
  console.error({ route: routePath(c, -1), status, code });
}

export type MailPurpose = "verify" | "change" | "reset";
export type MailFailure = "not_allowed" | "send_failed";

export function logMailFailure(purpose: MailPurpose, failure: MailFailure) {
  console.error({ mail: purpose, failure });
}

/** R2のファイルを消せなかった。日次処理が回収する */
export function logCleanupFailure(count: number) {
  console.error({ cleanup: "r2_delete_failed", count });
}
