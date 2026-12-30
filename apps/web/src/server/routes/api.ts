import { Hono } from "hono";
import { failure, handleError } from "../errors";
import { headers } from "../headers";

export interface Env {
  APP_ORIGIN: string;
  CONTENT_ORIGIN: string;
  ASSETS: Fetcher;
  DB: D1Database;
  WORKS_BUCKET: R2Bucket;
  SMOKE?: string;
}

export function createApp() {
  const app = new Hono<{ Bindings: Env }>();
  app.use(headers);
  app.onError(handleError);
  app.use("/api/v1/*", async (c, next) => {
    if (["POST", "PATCH", "PUT", "DELETE"].includes(c.req.method)) {
      const origin = c.req.header("Origin");
      if (!origin || origin === "null" || origin !== c.env.APP_ORIGIN)
        return failure(
          c,
          403,
          "FORBIDDEN_ORIGIN",
          "許可されていない送信元です",
        );
    }
    await next();
  });
  app.notFound((c) => {
    if (c.req.path === "/api" || c.req.path.startsWith("/api/"))
      return failure(c, 404, "NOT_FOUND", "見つかりませんでした");
    return c.env.ASSETS.fetch(c.req.raw);
  });
  return app;
}
