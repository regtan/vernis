import { updateWorkRequestSchema } from "@vernis/shared";
import { type Context, Hono } from "hono";
import { type AuthEnv, requireAuth } from "../auth/require-auth";
import { createDb } from "../db/client";
import { failure } from "../errors";
import { createWork } from "../services/create-work";
import { deleteWork } from "../services/delete-work";
import {
  getOwnedWork,
  listOwnedWorks,
  renameWork,
} from "../services/owned-works";
import { readHtmlFile, readUpload } from "../services/upload";
import { addVersion, deleteVersion, isOwned } from "../services/versions";
import { validate } from "../validate";

/** 他人の作品でも、存在を知らせないため同じ応答にする */
const notFound = (c: Context) =>
  failure(c, 404, "NOT_FOUND", "Dropが見つかりません");

export const workRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .get("/", async (c) =>
    c.json(
      await listOwnedWorks(
        createDb(c.env.DB),
        c.var.userId,
        c.env.APP_ORIGIN,
        c.req.query(),
      ),
    ),
  )
  .post("/", async (c) =>
    c.json(
      await createWork(c.env, c.var.userId, await readUpload(c.req.raw)),
      201,
    ),
  )
  .get("/:id", async (c) => {
    const work = await getOwnedWork(
      createDb(c.env.DB),
      c.req.param("id"),
      c.var.userId,
      c.env.APP_ORIGIN,
    );
    return work ? c.json(work) : notFound(c);
  })
  .patch("/:id", validate("json", updateWorkRequestSchema), async (c) => {
    const work = await renameWork(
      createDb(c.env.DB),
      c.req.param("id"),
      c.var.userId,
      c.env.APP_ORIGIN,
      c.req.valid("json").title,
    );
    return work ? c.json(work) : notFound(c);
  })
  .delete("/:id", async (c) =>
    (await deleteWork(c.env, c.executionCtx, c.req.param("id"), c.var.userId))
      ? c.body(null, 204)
      : notFound(c),
  )
  .post("/:id/versions", async (c) => {
    const id = c.req.param("id");
    // 他人の作品のために、ファイルを読んで保存しない
    if (!(await isOwned(c.env.DB, id, c.var.userId))) return notFound(c);
    const { bytes } = await readHtmlFile(c.req.raw);
    const version = await addVersion(c.env, id, c.var.userId, bytes);
    return version ? c.json(version, 201) : notFound(c);
  })
  .delete("/:id/versions/:versionNo{[1-9][0-9]{0,8}}", async (c) =>
    (await deleteVersion(
      c.env,
      c.executionCtx,
      c.req.param("id"),
      c.var.userId,
      Number(c.req.param("versionNo")),
    ))
      ? c.body(null, 204)
      : notFound(c),
  );
