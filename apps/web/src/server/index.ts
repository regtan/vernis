import "@vernis/shared";
import { WorkerEntrypoint } from "cloudflare:workers";

interface Env {
  DB: D1Database;
  WORKS_BUCKET: R2Bucket;
  SMOKE?: string;
}

export class ContentResolver extends WorkerEntrypoint<Env> {
  async resolve(contentKey: string): Promise<{ objectKey: string } | null> {
    if (this.env.SMOKE !== "1") return null;
    return this.env.DB.prepare("SELECT objectKey FROM smoke WHERE id = ?")
      .bind(contentKey)
      .first<{ objectKey: string }>();
  }
}

export default {
  async fetch(request, env) {
    const id = new URL(request.url).pathname.match(
      /^\/__smoke\/([a-f0-9-]{36})$/,
    )?.[1];
    if (env.SMOKE !== "1" || !id) return new Response(null, { status: 404 });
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
  },
} satisfies ExportedHandler<Env>;
