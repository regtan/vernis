import type { Env } from "../env";
import { discardHtml } from "./upload";

/**
 * 作品と関連する行を消し、応答の後に全版のHTMLを消す。
 * キーの取得と削除を同じbatchにし、直前に追加された版も取りこぼさない
 */
export async function deleteWork(
  { DB, WORKS_BUCKET }: Pick<Env, "DB" | "WORKS_BUCKET">,
  context: Pick<ExecutionContext, "waitUntil">,
  id: string,
  ownerId: string,
) {
  const [versions, deleted] = await DB.batch<{ content_key: string }>([
    DB.prepare(
      `SELECT content_key FROM work_version
       WHERE work_id = (SELECT id FROM work WHERE id = ? AND owner_id = ?)`,
    ).bind(id, ownerId),
    DB.prepare(
      "DELETE FROM work WHERE id = ? AND owner_id = ? RETURNING id",
    ).bind(id, ownerId),
  ]);
  // changesは連鎖して消えた行を含み得るため、返った行で判断する
  if (deleted.results.length === 0) return false;
  const keys = versions.results.map((row) => row.content_key);
  context.waitUntil(discardHtml(WORKS_BUCKET, keys));
  return true;
}
