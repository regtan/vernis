import type { MiddlewareHandler } from "hono";
import type { Env } from "./env";
export const headers: MiddlewareHandler<{ Bindings: Env }> = async (
  c,
  next,
) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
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
