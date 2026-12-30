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

/** ログイン中の利用者。未ログインならnull、照会できなければ例外 */
export async function currentUser(c: {
  env: Env;
  executionCtx: Pick<ExecutionContext, "waitUntil">;
  req: { raw: Request };
}) {
  const session = await createAuth(c.env, c.executionCtx).api.getSession({
    headers: c.req.raw.headers,
    // ここで延長するとCookieの期限が延びない。延長は/get-sessionに任せる
    query: { disableRefresh: true },
  });
  return session && { id: session.user.id, name: session.user.name };
}

export const requireAuth: MiddlewareHandler<AuthEnv> = async (c, next) => {
  const user = await currentUser(c);
  if (!user) return failure(c, 401, "UNAUTHENTICATED", "ログインが必要です");
  c.set("userId", user.id);
  c.set("displayName", user.name);
  await next();
};
