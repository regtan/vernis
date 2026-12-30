import {
  type Comment,
  type CreateCommentRequest,
  LIMITS,
  type Page,
} from "@vernis/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../db/client";
import { comment, work, workVersion } from "../db/schema";
import { Conflict, RateLimited } from "../errors";
import { type PageQuery, pagination } from "../pagination";
import type { Actor } from "./actor";

const WINDOW_MS = 60_000;

interface CommentRow {
  userId: string | null;
  guestHash: string | null;
}
/** 作品の投稿者と、コメントした本人だけが削除できる */
export function canDelete(
  row: CommentRow,
  ownerId: string,
  actor: Actor | null,
) {
  // 識別できない人どうしを、同じ本人とみなさない
  if (!actor) return false;
  return actor.kind === "user"
    ? actor.userId === ownerId || actor.userId === row.userId
    : actor.guestHash === row.guestHash;
}

/** 作品を閲覧できなければnull */
export async function listComments(
  db: Db,
  shareId: string,
  actor: Actor | null,
  query: PageQuery,
): Promise<Page<Comment> | null> {
  const { where, orderBy, take, page } = pagination(query, comment, "asc");
  const published = and(eq(work.shareId, shareId), isNull(work.hiddenAt));
  const [[target], rows] = await db.batch([
    db.select({ ownerId: work.ownerId }).from(work).where(published),
    db
      .select({
        id: comment.id,
        authorName: comment.authorName,
        body: comment.body,
        versionNo: comment.versionNo,
        createdAt: comment.createdAt,
        userId: comment.userId,
        guestHash: comment.guestHash,
        deletedAt: workVersion.deletedAt,
      })
      .from(comment)
      .innerJoin(work, eq(work.id, comment.workId))
      .innerJoin(
        workVersion,
        and(
          eq(workVersion.workId, comment.workId),
          eq(workVersion.versionNo, comment.versionNo),
        ),
      )
      .where(and(published, where))
      .orderBy(...orderBy)
      .limit(take),
  ]);
  if (!target) return null;
  const { items, nextCursor } = page(rows);
  return {
    items: items.map((row) => ({
      id: row.id,
      authorName: row.authorName,
      body: row.body,
      versionNo: row.versionNo,
      versionDeleted: row.deletedAt !== null,
      createdAt: new Date(row.createdAt).toISOString(),
      canDelete: canDelete(row, target.ownerId, actor),
    })),
    nextCursor,
  };
}

/** 作品を閲覧できなければnull。版の削除と回数の超過は例外 */
export async function createComment(
  db: D1Database,
  shareId: string,
  actor: Actor,
  { body, versionNo }: CreateCommentRequest,
  authorName: string,
): Promise<Comment | null> {
  const id = crypto.randomUUID();
  const now = Date.now();
  const userId = actor.kind === "user" ? actor.userId : null;
  const guestHash = actor.kind === "guest" ? actor.guestHash : null;
  // 同時に送られても上限を超えないよう、条件の確認を登録と同じ文に含める
  const statements = [
    db
      .prepare(
        `INSERT INTO comment
           (id, work_id, version_no, user_id, guest_hash, author_name, body, created_at)
         SELECT ?1, w.id, v.version_no, ?2, ?3, ?4, ?5, ?6
         FROM work w
         JOIN work_version v ON v.work_id = w.id
           AND v.version_no = ?7 AND v.deleted_at IS NULL
         WHERE w.share_id = ?8 AND w.hidden_at IS NULL AND (
           ?3 IS NULL OR (
             SELECT count(*) FROM comment
             WHERE guest_hash = ?3 AND created_at > ?9
           ) < ?10
         )
         RETURNING id`,
      )
      .bind(
        id,
        userId,
        guestHash,
        authorName,
        body,
        now,
        versionNo,
        shareId,
        now - WINDOW_MS,
        LIMITS.guestCommentsPerMinute,
      ),
    db
      .prepare(
        `SELECT EXISTS (
           SELECT 1 FROM work_version v
           WHERE v.work_id = w.id AND v.version_no = ? AND v.deleted_at IS NULL
         ) AS active
         FROM work w WHERE w.share_id = ? AND w.hidden_at IS NULL`,
      )
      .bind(versionNo, shareId),
  ];
  if (guestHash !== null) {
    // 上限に達しているとき、これが1分たてば次を送れる
    statements.push(
      db
        .prepare(
          `SELECT created_at FROM comment
         WHERE guest_hash = ? AND created_at > ?
         ORDER BY created_at DESC LIMIT 1 OFFSET ?`,
        )
        .bind(guestHash, now - WINDOW_MS, LIMITS.guestCommentsPerMinute - 1),
    );
  }
  const [inserted, state, recent] = await db.batch<{
    active: number;
    created_at: number;
  }>(statements);
  if (inserted.results.length === 0) {
    const [target] = state.results;
    if (!target) return null;
    if (!target.active) throw new Conflict("VERSION_DELETED");
    const oldest = recent?.results[0]?.created_at ?? now;
    throw new RateLimited(
      Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000)),
    );
  }
  return {
    id,
    authorName,
    body,
    versionNo,
    versionDeleted: false,
    createdAt: new Date(now).toISOString(),
    canDelete: true,
  };
}

/** 削除できるコメントがなければfalse */
export async function deleteComment(
  db: D1Database,
  shareId: string,
  id: string,
  actor: Actor,
) {
  const userId = actor.kind === "user" ? actor.userId : null;
  const guestHash = actor.kind === "guest" ? actor.guestHash : null;
  const { results } = await db
    .prepare(
      `DELETE FROM comment
       WHERE id = ?1 AND EXISTS (
         SELECT 1 FROM work w
         WHERE w.id = comment.work_id AND w.share_id = ?2 AND w.hidden_at IS NULL
           AND (w.owner_id = ?3 OR comment.user_id = ?3 OR comment.guest_hash = ?4)
       )
       RETURNING id`,
    )
    .bind(id, shareId, userId, guestHash)
    .run();
  return results.length > 0;
}
