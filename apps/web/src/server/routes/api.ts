import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { authHandler } from "../auth/handler";
import type { Env } from "../env";
import { failure, handleError } from "../errors";
import { headers } from "../headers";
import { invitationRoutes } from "./invitations";
import { sharedRoutes } from "./shared";
import { signupRoutes } from "./signup";
import { workRoutes } from "./works";

export function createApp() {
  const app = new Hono<{ Bindings: Env }>();
  app.use(headers);
  app.onError(handleError);
  app.use("/api/*", async (c, next) => {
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
  const limit = bodyLimit({
    maxSize: 64 * 1024,
    onError: (c) =>
      failure(c, 413, "VALIDATION_ERROR", "本文は64KB以下にしてください"),
  });
  app.use("/api/*", (c, next) => {
    if (
      c.req.method === "POST" &&
      /^\/api\/v1\/works(?:\/[^/]+\/versions)?$/.test(c.req.path)
    )
      return next();
    return limit(c, next);
  });
  app.all("/api/auth/*", authHandler);
  app.route("/api/v1/signup", signupRoutes);
  app.route("/api/v1/invitations", invitationRoutes);
  app.route("/api/v1/works", workRoutes);
  app.route("/api/v1/shared", sharedRoutes);
  app.notFound((c) => {
    if (c.req.path === "/api" || c.req.path.startsWith("/api/"))
      return failure(c, 404, "NOT_FOUND", "見つかりませんでした");
    return c.env.ASSETS.fetch(c.req.raw);
  });
  return app;
}
