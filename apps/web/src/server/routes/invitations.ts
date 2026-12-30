import type { CreatedInvitation } from "@vernis/shared";
import { Hono } from "hono";
import { type AuthEnv, requireAuth } from "../auth/require-auth";
import { createDb } from "../db/client";
import { failure } from "../errors";
import {
  issueInvitation,
  listInvitations,
  revokeInvitation,
  toInvitation,
} from "../services/invitations";

export const invitationRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .get("/", async (c) =>
    c.json(
      await listInvitations(createDb(c.env.DB), c.var.userId, c.req.query()),
    ),
  )
  .post("/", async (c) => {
    const now = Date.now();
    const { code, ...row } = await issueInvitation(c.env.DB, c.var.userId, now);
    const invitation = toInvitation(
      { ...row, usedAt: null, revokedAt: null },
      now,
    );
    return c.json({ ...invitation, code } satisfies CreatedInvitation, 201);
  })
  .delete("/:id", async (c) =>
    (await revokeInvitation(c.env.DB, c.req.param("id"), c.var.userId))
      ? c.body(null, 204)
      : failure(c, 404, "NOT_FOUND", "見つかりませんでした"),
  );
