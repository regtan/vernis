import type {
  OwnedVersion,
  OwnedWork,
  OwnedWorkDetail,
  Page,
} from "@vernis/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { work, workVersion } from "../db/schema";
import type { Env } from "../env";
import { type PageQuery, pagination } from "../pagination";

const iso = (time: number) => new Date(time).toISOString();

type Origins = Pick<Env, "APP_ORIGIN" | "CONTENT_ORIGIN">;
const latest = sql`FROM work_version v WHERE v.work_id = work.id AND v.deleted_at IS NULL ORDER BY v.version_no DESC LIMIT 1`;

const ownedWorkColumns = {
  id: work.id,
  shareId: work.shareId,
  title: work.title,
  hiddenAt: work.hiddenAt,
  createdAt: work.createdAt,
  updatedAt: work.updatedAt,
  latestVersionNo: sql<number>`(SELECT v.version_no ${latest})`,
  contentKey: sql<string>`(SELECT v.content_key ${latest})`,
  commentCount: sql<number>`(SELECT count(*) FROM comment c WHERE c.work_id = work.id)`,
  reactionCount: sql<number>`(SELECT count(*) FROM reaction r WHERE r.work_id = work.id)`,
};
interface OwnedWorkRow {
  id: string;
  shareId: string;
  title: string;
  hiddenAt: number | null;
  createdAt: number;
  updatedAt: number;
  latestVersionNo: number;
  contentKey: string;
  commentCount: number;
  reactionCount: number;
}

function toOwnedWork(row: OwnedWorkRow, origins: Origins): OwnedWork {
  return {
    id: row.id,
    shareUrl: `${origins.APP_ORIGIN}/w/${row.shareId}`,
    title: row.title,
    contentUrl:
      row.hiddenAt === null
        ? `${origins.CONTENT_ORIGIN}/v/${row.contentKey}`
        : null,
    latestVersionNo: row.latestVersionNo,
    commentCount: row.commentCount,
    reactionCount: row.reactionCount,
    hidden: row.hiddenAt !== null,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

export function toOwnedVersion(
  row: Pick<
    typeof workVersion.$inferSelect,
    "versionNo" | "byteSize" | "createdAt" | "deletedAt"
  >,
): OwnedVersion {
  return {
    versionNo: row.versionNo,
    byteSize: row.byteSize,
    createdAt: iso(row.createdAt),
    deleted: row.deletedAt !== null,
  };
}

const ownedBy = (id: string, ownerId: string) =>
  and(eq(work.id, id), eq(work.ownerId, ownerId));

export async function getOwnedWork(
  db: Db,
  id: string,
  ownerId: string,
  origins: Origins,
): Promise<OwnedWorkDetail | null> {
  const [[row], versions] = await db.batch([
    db.select(ownedWorkColumns).from(work).where(ownedBy(id, ownerId)),
    db
      .select({
        versionNo: workVersion.versionNo,
        byteSize: workVersion.byteSize,
        createdAt: workVersion.createdAt,
        deletedAt: workVersion.deletedAt,
      })
      .from(workVersion)
      .where(eq(workVersion.workId, id))
      .orderBy(asc(workVersion.versionNo)),
  ]);
  if (!row) return null;
  return {
    ...toOwnedWork(row, origins),
    versions: versions.map(toOwnedVersion),
  };
}

export async function listOwnedWorks(
  db: Db,
  ownerId: string,
  origins: Origins,
  query: PageQuery,
): Promise<Page<OwnedWork>> {
  const { where, orderBy, take, page } = pagination(query, work, "desc");
  const rows = await db
    .select(ownedWorkColumns)
    .from(work)
    .where(and(eq(work.ownerId, ownerId), where))
    .orderBy(...orderBy)
    .limit(take);
  const { items, nextCursor } = page(rows);
  return { items: items.map((row) => toOwnedWork(row, origins)), nextCursor };
}

export async function renameWork(
  db: Db,
  id: string,
  ownerId: string,
  origins: Origins,
  title: string,
): Promise<OwnedWork | null> {
  const [, [row]] = await db.batch([
    db
      .update(work)
      .set({ title, updatedAt: Date.now() })
      .where(ownedBy(id, ownerId)),
    db.select(ownedWorkColumns).from(work).where(ownedBy(id, ownerId)),
  ]);
  return row ? toOwnedWork(row, origins) : null;
}
