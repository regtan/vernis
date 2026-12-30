import { WorkerEntrypoint } from "cloudflare:workers";

import { createApp, type Env } from "./routes/api";

export class ContentResolver extends WorkerEntrypoint<Env> {
  async resolve(contentKey: string): Promise<{ objectKey: string } | null> {
    if (this.env.SMOKE !== "1") return null;
    return this.env.DB.prepare("SELECT objectKey FROM smoke WHERE id = ?")
      .bind(contentKey)
      .first<{ objectKey: string }>();
  }
}

const app = createApp().get("/__smoke/:id", async (c) => {
  const { env } = c;
  const id = c.req.param("id");
  if (env.SMOKE !== "1" || !/^[a-f0-9-]{36}$/.test(id))
    return c.body(null, 404);
  const objectKey = `smoke/${crypto.randomUUID()}`;
  await env.DB.exec(
    "CREATE TABLE IF NOT EXISTS smoke (id TEXT PRIMARY KEY, objectKey TEXT NOT NULL)",
  );
  await env.WORKS_BUCKET.put(objectKey, `配信 ${id}`);
  try {
    await env.DB.prepare("INSERT INTO smoke VALUES (?, ?)")
      .bind(id, objectKey)
      .run();
  } catch (error) {
    await env.WORKS_BUCKET.delete(objectKey);
    throw error;
  }
  return new Response(`本体 ${id}`);
});
export type AppType = typeof app;
export default app;
