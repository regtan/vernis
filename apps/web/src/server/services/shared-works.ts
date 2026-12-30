import type { SharedWork } from "@vernis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Db } from "../db/client";
import { user, work, workVersion } from "../db/schema";

/** 閲覧者向けの応答。利用者や作品の内部IDを含めない */
export async function getSharedWork(
  db: Db,
  shareId: string,
  viewerId: string | undefined,
  contentOrigin: string,
): Promise<SharedWork | null> {
  // 版の追加や削除と競合しても食い違わないよう、1回の問い合わせで読む
  const rows = await db
    .select({
      title: work.title,
      ownerId: work.ownerId,
      ownerName: user.name,
      versionNo: workVersion.versionNo,
      contentKey: workVersion.contentKey,
      createdAt: workVersion.createdAt,
    })
    .from(work)
    .innerJoin(user, eq(user.id, work.ownerId))
    .innerJoin(
      workVersion,
      and(eq(workVersion.workId, work.id), isNull(workVersion.deletedAt)),
    )
    .where(and(eq(work.shareId, shareId), isNull(work.hiddenAt)))
    .orderBy(asc(workVersion.versionNo));
  const latest = rows.at(-1);
  if (!latest) return null;
  return {
    title: latest.title,
    ownerName: latest.ownerName,
    isOwner: latest.ownerId === viewerId,
    latestVersionNo: latest.versionNo,
    versions: rows.map(({ versionNo, contentKey, createdAt }) => ({
      versionNo,
      contentUrl: `${contentOrigin}/v/${contentKey}`,
      createdAt: new Date(createdAt).toISOString(),
    })),
  };
}
