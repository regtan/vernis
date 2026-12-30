import type { QueryClient } from "@tanstack/react-query";
import { commentSchema, reactionSummarySchema } from "@vernis/shared";
import { ApiFailure } from "./api";
import { sessionQuery } from "./auth/session";
import { apiQuery, pageQuery } from "./queries";
import { refreshShared, sharedPath, sharedQuery } from "./shared";

export const commentsPath = (shareId: string) =>
  `${sharedPath(shareId)}/comments` as const;
export const commentsQuery = (shareId: string) =>
  pageQuery(commentsPath(shareId), commentSchema);

export const reactionsPath = (shareId: string) =>
  `${sharedPath(shareId)}/reactions` as const;
export const reactionsSchema = reactionSummarySchema.array();
export const reactionsQuery = (shareId: string) =>
  apiQuery(reactionsPath(shareId), reactionsSchema);

export const isGone = (error: unknown) =>
  error instanceof ApiFailure && error.status === 404;

/** 取得中の結果を捨てる。古い内容で上書きしないため */
export function cancelFeed(
  client: QueryClient,
  shareId: string,
  reason: "pause" | "write",
) {
  for (const { queryKey } of [commentsQuery(shareId), reactionsQuery(shareId)])
    if (
      reason === "write" ||
      client.getQueryState(queryKey)?.data !== undefined
    )
      void client.cancelQueries({ queryKey });
}

let last: Promise<unknown> = Promise.resolve();
let writing = 0;

/**
 * コメントとリアクションの変更を、1件ずつ順に送る。
 * 最初の操作が重なると、ゲストの識別子が2つ発行されてしまう
 */
export async function writeFeed<T>(
  client: QueryClient,
  shareId: string,
  task: () => Promise<T>,
): Promise<T> {
  writing++;
  cancelFeed(client, shareId, "write");
  const turn = last.then(() => {
    if (!client.getQueryData(sessionQuery.queryKey) && navigator.locks)
      return navigator.locks.request("vernis-feedback", task);
    return task();
  });
  last = turn.catch(() => {});
  try {
    return await turn;
  } finally {
    writing--;
    void refreshFeed(client, shareId);
  }
}

/** コメントを先頭からすべて取り直し、リアクションの件数も更新する */
export async function refreshFeed(client: QueryClient, shareId: string) {
  // 変更中に取得しても古くなる。変更が終わったときに改めて呼ばれる
  if (writing > 0) return;
  const [comments, reactions] = await Promise.allSettled([
    client.fetchInfiniteQuery({
      ...commentsQuery(shareId),
      pages: Number.MAX_SAFE_INTEGER,
    }),
    client.fetchQuery(reactionsQuery(shareId)),
  ]);
  const gone = [comments, reactions].some(
    (result) => result.status === "rejected" && isGone(result.reason),
  );
  // コメントの付いた版が削除されていれば、版の一覧も古い
  const shown = client.getQueryData(sharedQuery(shareId).queryKey);
  const stale =
    comments.status === "fulfilled" &&
    comments.value.pages.some((page) =>
      page.items.some(
        (comment) =>
          comment.versionDeleted &&
          shown?.versions.some((v) => v.versionNo === comment.versionNo),
      ),
    );
  if (gone || stale) await refreshShared(client, shareId);
}
