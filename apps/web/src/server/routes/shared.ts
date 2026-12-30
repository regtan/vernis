import {
  createCommentRequestSchema,
  guestCommentRequestSchema,
  reactionKeySchema,
} from "@vernis/shared";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { currentUser } from "../auth/require-auth";
import { createDb } from "../db/client";
import type { Env } from "../env";
import { failure } from "../errors";
import { limitByIp } from "../rate-limit";
import { issueGuest, readActor } from "../services/actor";
import {
  createComment,
  deleteComment,
  listComments,
} from "../services/comments";
import {
  addReaction,
  getReactions,
  removeReaction,
} from "../services/reactions";
import { getSharedWork } from "../services/shared-works";
import { validate } from "../validate";

/** 削除、非公開、不明を区別せずに返す */
const notFound = (c: Context, message = "作品が見つかりません") =>
  failure(c, 404, "NOT_FOUND", message);

const reactionParams = z.object({
  shareId: z.string(),
  key: reactionKeySchema,
});

/** ログインしていない閲覧者も使う */
export const sharedRoutes = new Hono<{ Bindings: Env }>()
  .use(async (c, next) => {
    if (c.req.method !== "GET") await limitByIp(c, c.env.FEEDBACK_LIMITER);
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
  })
  .get("/:shareId/comments", async (c) => {
    const comments = await listComments(
      createDb(c.env.DB),
      c.req.param("shareId"),
      await readActor(c),
      c.req.query(),
    );
    return comments ? c.json(comments) : notFound(c);
  })
  .post(
    "/:shareId/comments",
    validate("json", createCommentRequestSchema),
    async (c) => {
      const input = c.req.valid("json");
      const known = await readActor(c);
      const authorName =
        known?.kind === "user"
          ? known.name
          : guestCommentRequestSchema.parse(input).guestName;
      const comment = await createComment(
        c.env.DB,
        c.req.param("shareId"),
        known ?? (await issueGuest(c)),
        input,
        authorName,
      );
      return comment ? c.json(comment, 201) : notFound(c);
    },
  )
  .delete("/:shareId/comments/:commentId", async (c) => {
    const actor = await readActor(c);
    const { shareId, commentId } = c.req.param();
    return actor && (await deleteComment(c.env.DB, shareId, commentId, actor))
      ? c.body(null, 204)
      : notFound(c, "コメントが見つかりません");
  })
  .get("/:shareId/reactions", async (c) => {
    const reactions = await getReactions(
      c.env.DB,
      c.req.param("shareId"),
      await readActor(c),
    );
    return reactions ? c.json(reactions) : notFound(c);
  })
  .put(
    "/:shareId/reactions/:key",
    validate("param", reactionParams),
    async (c) => {
      const { shareId, key } = c.req.valid("param");
      const actor = (await readActor(c)) ?? (await issueGuest(c));
      const reactions = await addReaction(c.env.DB, shareId, actor, key);
      return reactions ? c.json(reactions) : notFound(c);
    },
  )
  .delete(
    "/:shareId/reactions/:key",
    validate("param", reactionParams),
    async (c) => {
      const { shareId, key } = c.req.valid("param");
      const actor = await readActor(c);
      const reactions = await removeReaction(c.env.DB, shareId, actor, key);
      return reactions ? c.json(reactions) : notFound(c);
    },
  );
