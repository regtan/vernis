import { Hono } from "hono";
import { type AuthEnv, requireAuth } from "../auth/require-auth";
import { createWork } from "../services/create-work";
import { readUpload } from "../services/upload";

export const workRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .post("/", async (c) =>
    c.json(
      await createWork(c.env, c.var.userId, await readUpload(c.req.raw)),
      201,
    ),
  );
