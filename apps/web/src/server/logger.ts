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

/** 日次処理の結果。件数だけを残し、未完了の工程があれば警告にする */
export function logDailyJob(
  files: { deleted: number; skipped: number; complete: boolean },
  auth: Record<"session" | "verification" | "rateLimit", number | null>,
) {
  // Cloudflareのログで認証関連の項目名により件数が伏せられるのを避ける。
  const rows = {
    expiredLogins: auth.session,
    expiredLinks: auth.verification,
    oldLimits: auth.rateLimit,
  };
  const failed = [
    ...(files.complete && files.skipped === 0 ? [] : ["files"]),
    ...Object.entries(rows)
      .filter(([, count]) => count === null)
      .map(([name]) => name),
  ];
  const report = { daily: failed.length > 0 ? "incomplete" : "done", failed };
  console[failed.length > 0 ? "error" : "log"]({ ...report, files, rows });
}
