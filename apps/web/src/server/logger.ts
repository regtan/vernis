import type { ErrorCode } from "@vernis/shared";
import type { Context } from "hono";
import { routePath } from "hono/route";

export function logError(c: Context, status: number, code: ErrorCode) {
  console.error({ route: routePath(c, -1), status, code });
}
