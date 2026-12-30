import type { Context } from "hono";
import type { Env } from "../env";
import { failure } from "../errors";
import { logError } from "../logger";
import { createAuth } from "./config";

const routes = new Set([
  "GET /get-session",
  "GET /verify-email",
  "POST /sign-in/username",
  "POST /sign-out",
  "POST /request-password-reset",
  "POST /reset-password",
  "POST /change-password",
  "POST /change-email",
  "POST /send-verification-email",
]);

/** 使う経路だけをBetter Authに渡す */
export async function authHandler(c: Context<{ Bindings: Env }>) {
  const path = c.req.path.slice("/api/auth".length);
  if (!routes.has(`${c.req.method} ${path}`))
    return failure(c, 404, "NOT_FOUND", "見つかりませんでした");
  const response = await createAuth(c.env, c.executionCtx).handler(c.req.raw);
  if (response.status < 400) return response;
  logError(c, response.status, "AUTH_ERROR");
  const retryAfter = response.headers.get("X-Retry-After");
  if (!retryAfter) return response;
  const limited = new Response(response.body, response);
  limited.headers.set("Retry-After", retryAfter);
  return limited;
}
