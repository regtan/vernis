import { type Context, Hono } from "hono";
import { currentUser } from "../auth/require-auth";
import { createDb } from "../db/client";
import type { Env } from "../env";
import { failure } from "../errors";
import { getSharedWork } from "../services/shared-works";

/** 削除、非公開、不明を区別せずに返す */
const notFound = (c: Context) =>
  failure(c, 404, "NOT_FOUND", "作品が見つかりません");

/** ログインしていない閲覧者も使う */
export const sharedRoutes = new Hono<{ Bindings: Env }>()
  .use(async (c, next) => {
    await next();
    // 削除と非公開をすぐに反映する。応答は閲覧者によっても変わる
    c.header("Cache-Control", "private, no-store");
  })
  .get("/:shareId", async (c) => {
    const viewer = await currentUser(c);
    const work = await getSharedWork(
      createDb(c.env.DB),
      c.req.param("shareId"),
      viewer?.id,
      c.env.CONTENT_ORIGIN,
    );
    return work ? c.json(work) : notFound(c);
  });
