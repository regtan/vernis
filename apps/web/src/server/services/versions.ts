import { LIMITS, type OwnedVersion } from "@vernis/shared";
import type { Env } from "../env";
import { Conflict } from "../errors";
import { toOwnedVersion } from "./owned-works";
import { discardHtml, saveHtml } from "./upload";

type Bindings = Pick<Env, "DB" | "WORKS_BUCKET">;
const OWNED = "SELECT id FROM work WHERE id = ? AND owner_id = ?";

export const isOwned = async (db: D1Database, id: string, ownerId: string) =>
  (await db.prepare(OWNED).bind(id, ownerId).first()) !== null;

/** 作品がなければnull、上限なら例外 */
export async function addVersion(
  env: Bindings,
  workId: string,
  ownerId: string,
  bytes: Uint8Array,
): Promise<OwnedVersion | null> {
  const { DB } = env;
  const id = crypto.randomUUID();
  const now = Date.now();
  let owned = true;
  const added = await saveHtml(env, bytes, async (contentKey) => {
    const [inserted, , owner] = await DB.batch([
      DB.prepare(
        `INSERT INTO work_version (id, work_id, version_no, content_key, byte_size, created_at)
         SELECT ?, w.id, w.next_version_no, ?, ?, ? FROM work w
         WHERE w.id = ? AND w.owner_id = ? AND (
           SELECT count(*) FROM work_version v
           WHERE v.work_id = w.id AND v.deleted_at IS NULL
         ) < ?
         RETURNING id`,
      ).bind(
        id,
        contentKey,
        bytes.byteLength,
        now,
        workId,
        ownerId,
        LIMITS.activeVersionsPerWork,
      ),
      DB.prepare(
        `UPDATE work SET next_version_no = next_version_no + 1, updated_at = ?
         WHERE id = ? AND owner_id = ?
           AND EXISTS (SELECT 1 FROM work_version WHERE id = ?)`,
      ).bind(now, workId, ownerId, id),
      DB.prepare(OWNED).bind(workId, ownerId),
    ]);
    owned = owner.results.length > 0;
    return inserted.results.length > 0;
  });
  if (!added) {
    if (owned) throw new Conflict("VERSION_LIMIT");
    return null;
  }
  const row = await DB.prepare(
    `SELECT version_no AS versionNo, byte_size AS byteSize,
       created_at AS createdAt, deleted_at AS deletedAt
     FROM work_version WHERE id = ?`,
  )
    .bind(id)
    .first<Parameters<typeof toOwnedVersion>[0]>();
  return row && toOwnedVersion(row);
}

/** 対象がなければfalse、最後の版なら例外。行は残し、コメントと番号を保つ */
export async function deleteVersion(
  { DB, WORKS_BUCKET }: Bindings,
  context: Pick<ExecutionContext, "waitUntil">,
  workId: string,
  ownerId: string,
  versionNo: number,
) {
  const now = Date.now();
  const target = `work_id = (${OWNED}) AND version_no = ? AND deleted_at IS NULL`;
  const [deleted, , remaining] = await DB.batch<{ content_key: string }>([
    DB.prepare(
      `UPDATE work_version SET deleted_at = ?
       WHERE ${target} AND (
         SELECT count(*) FROM work_version v
         WHERE v.work_id = work_version.work_id AND v.deleted_at IS NULL
       ) >= 2
       RETURNING content_key`,
    ).bind(now, workId, ownerId, versionNo),
    DB.prepare(
      `UPDATE work SET updated_at = ? WHERE id = ? AND owner_id = ?
         AND EXISTS (
           SELECT 1 FROM work_version
           WHERE work_id = work.id AND version_no = ? AND deleted_at = ?
         )`,
    ).bind(now, workId, ownerId, versionNo, now),
    DB.prepare(`SELECT content_key FROM work_version WHERE ${target}`).bind(
      workId,
      ownerId,
      versionNo,
    ),
  ]);
  if (deleted.results.length === 0) {
    if (remaining.results.length > 0) throw new Conflict("LAST_VERSION");
    return false;
  }
  const keys = deleted.results.map((row) => row.content_key);
  context.waitUntil(discardHtml(WORKS_BUCKET, keys));
  return true;
}
