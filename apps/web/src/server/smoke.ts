import { Hono } from "hono";
import type { Env } from "./env";
import { newInvitation } from "./services/invitation-code";
import { readMailLog } from "./services/mailer";

/** ローカルとテストだけの経路。公開環境では、必要な設定がないため常に404になる */
export const smokeRoutes = new Hono<{ Bindings: Env }>()
  .get("/__dev/mails", async (c) =>
    c.env.MAIL_LOG
      ? c.json(await readMailLog(c.env.MAIL_LOG))
      : c.body(null, 404),
  )
  .get("/__smoke/invitation", async (c) => {
    if (c.env.SMOKE !== "1") return c.body(null, 404);
    const { code, row } = await newInvitation(Date.now(), 30);
    await c.env.DB.prepare(
      "INSERT INTO invitation (id, code_hash, code_hint, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(row.id, row.codeHash, row.codeHint, row.createdAt, row.expiresAt)
      .run();
    return c.text(code);
  });
