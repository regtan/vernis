import {
  REACTIONS,
  type ReactionKey,
  type ReactionSummary,
} from "@vernis/shared";
import { type Actor, actorKey } from "./actor";

interface Count {
  emoji: string;
  count: number;
  reacted: number;
}
/** 付いていない種類を0件で補い、決まった順に並べる */
export function summarize(rows: Count[]): ReactionSummary[] {
  return (Object.keys(REACTIONS) as ReactionKey[]).map((key) => {
    const row = rows.find(({ emoji }) => emoji === key);
    return { key, count: row?.count ?? 0, reacted: Boolean(row?.reacted) };
  });
}

const PUBLISHED =
  "SELECT id FROM work WHERE share_id = ? AND hidden_at IS NULL";

/** 必要なら変更してから、最新の件数を返す。作品を閲覧できなければnull */
async function changeAndCount(
  db: D1Database,
  shareId: string,
  actor: Actor | null,
  change?: D1PreparedStatement,
) {
  const results = await db.batch([
    ...(change ? [change] : []),
    db.prepare(PUBLISHED).bind(shareId),
    db
      .prepare(
        `SELECT emoji, count(*) AS count, max(actor_key = ?) AS reacted
         FROM reaction WHERE work_id = (${PUBLISHED}) GROUP BY emoji`,
      )
      .bind(actor ? actorKey(actor) : "", shareId),
  ]);
  const [target, counts] = results.slice(-2);
  return target.results.length > 0
    ? summarize(counts.results as unknown as Count[])
    : null;
}

export const getReactions = (
  db: D1Database,
  shareId: string,
  actor: Actor | null,
) => changeAndCount(db, shareId, actor);

/** 何度呼んでも、1人につき種類ごとに1件になる */
export const addReaction = (
  db: D1Database,
  shareId: string,
  actor: Actor,
  key: ReactionKey,
) =>
  changeAndCount(
    db,
    shareId,
    actor,
    db
      .prepare(
        `INSERT INTO reaction (work_id, actor_key, emoji, created_at)
         SELECT id, ?, ?, ? FROM (${PUBLISHED}) WHERE true
         ON CONFLICT DO NOTHING`,
      )
      .bind(actorKey(actor), key, Date.now(), shareId),
  );

export const removeReaction = (
  db: D1Database,
  shareId: string,
  actor: Actor | null,
  key: ReactionKey,
) =>
  changeAndCount(
    db,
    shareId,
    actor,
    actor
      ? db
          .prepare(
            `DELETE FROM reaction
             WHERE work_id = (${PUBLISHED}) AND actor_key = ? AND emoji = ?`,
          )
          .bind(shareId, actorKey(actor), key)
      : undefined,
  );
