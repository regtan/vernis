import type { MiddlewareHandler } from "hono";
import type { Env } from "./env";
export const headers: MiddlewareHandler<{ Bindings: Env }> = async (
  c,
  next,
) => {
  const origin = new URL(c.env.APP_ORIGIN);
  const url = new URL(c.req.url);
  const secure = origin.protocol === "https:";
  if (secure && url.protocol === "http:") {
    c.res =
      c.req.method === "GET" || c.req.method === "HEAD"
        ? c.redirect(origin.origin + url.pathname + url.search, 308)
        : c.body(null, 403);
  } else {
    await next();
    if (secure && url.protocol === "https:")
      c.header("Strict-Transport-Security", "max-age=2592000");
  }
  c.header("X-Content-Type-Options", "nosniff");
  // 作品が開いた別サイトの窓から opener 経由で本体を移動させない。
  c.header("Cross-Origin-Opener-Policy", "same-origin");
  if (c.req.path === "/api" || c.req.path.startsWith("/api/"))
    c.header("Cache-Control", "private, no-store");
  c.header(
    "Content-Security-Policy",
    `default-src 'self'; frame-src ${c.env.CONTENT_ORIGIN}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
  );
  c.header("Referrer-Policy", "same-origin");
  if (
    c.req.path.startsWith("/w/") ||
    c.req.path.startsWith("/api/v1/shared/")
  ) {
    c.header("X-Robots-Tag", "noindex, nofollow");
  }
};
