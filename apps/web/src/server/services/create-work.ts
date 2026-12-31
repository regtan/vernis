import type { OwnedWorkDetail } from "@vernis/shared";
import { createDb } from "../db/client";
import type { Env } from "../env";
import { getOwnedWork } from "./owned-works";
import { randomKey, saveHtml, type Upload } from "./upload";

export async function createWork(
  env: Pick<Env, "DB" | "WORKS_BUCKET" | "APP_ORIGIN">,
  ownerId: string,
  { bytes, title }: Upload,
): Promise<OwnedWorkDetail> {
  const { DB, APP_ORIGIN } = env;
  const id = crypto.randomUUID();
  const shareId = randomKey();
  const now = Date.now();
  await saveHtml(env, bytes, async (contentKey) => {
    await DB.batch([
      DB.prepare(
        `INSERT INTO work (id, share_id, owner_id, title, next_version_no, created_at, updated_at)
         VALUES (?, ?, ?, ?, 2, ?, ?)`,
      ).bind(id, shareId, ownerId, title, now, now),
      DB.prepare(
        `INSERT INTO work_version (id, work_id, version_no, content_key, byte_size, created_at)
         VALUES (?, ?, 1, ?, ?, ?)`,
      ).bind(crypto.randomUUID(), id, contentKey, bytes.byteLength, now),
    ]);
    return true;
  });
  const created = await getOwnedWork(createDb(DB), id, ownerId, APP_ORIGIN);
  if (!created) throw new Error("登録したDropを取得できませんでした");
  return created;
}
