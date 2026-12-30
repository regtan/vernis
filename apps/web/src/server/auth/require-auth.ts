import type { MiddlewareHandler } from "hono";
import type { Env } from "../env";
import { failure } from "../errors";
import { createAuth } from "./config";

export interface AuthVariables {
  userId: string;
  displayName: string;
}
export interface AuthEnv {
  Bindings: Env;
  Variables: AuthVariables;
}

export const requireAuth: MiddlewareHandler<AuthEnv> = async (c, next) => {
  const session = await createAuth(c.env, c.executionCtx).api.getSession({
    headers: c.req.raw.headers,
    // ここで延長するとCookieの期限が延びない。延長は/get-sessionに任せる
    query: { disableRefresh: true },
  });
  if (!session) return failure(c, 401, "UNAUTHENTICATED", "ログインが必要です");
  c.set("userId", session.user.id);
  c.set("displayName", session.user.name);
  await next();
};
