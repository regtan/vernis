import type { MiddlewareHandler } from "hono";
import type { Env } from "./routes/api";
export const headers: MiddlewareHandler<{ Bindings: Env }> = async (
  c,
  next,
) => {
  await next();
  c.header(
    "Content-Security-Policy",
    `default-src 'self'; frame-src ${c.env.CONTENT_ORIGIN}; frame-ancestors 'none'`,
  );
  c.header("Referrer-Policy", "same-origin");
  if (
    c.req.path.startsWith("/w/") ||
    c.req.path.startsWith("/api/v1/shared/")
  ) {
    c.header("X-Robots-Tag", "noindex, nofollow");
  }
};
