import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { Comment } from "@vernis/shared";
import { type RefObject, useEffect, useState } from "react";
import { requestVoid } from "../api";
import { commentsPath, commentsQuery, isGone, writeFeed } from "../feedback";
import { formatDateTime } from "../format";
import { refreshShared, sharedUrl } from "../shared";
import { CommentForm } from "./CommentForm";
import { ConfirmDialog } from "./ConfirmDialog";
import { KeepPosition } from "./KeepPosition";
import { LegalLinks } from "./LegalLinks";
import { LoadMore } from "./LoadMore";
import { Loading } from "./Status";

export function useComments(shareId: string) {
  const query = commentsQuery(shareId);
  const list = useInfiniteQuery(query);
  // 取得の間に増減があると、同じコメントが2度届くことがある
  const items = list.data && [
    ...new Map(
      list.data.pages.flatMap((page) => page.items).map((c) => [c.id, c]),
    ).values(),
  ];
  return { items, list, query };
}

export function Comments({
  shareId,
  versionNo,
  versionDeleted,
  heading,
  comments,
}: {
  shareId: string;
  versionNo: number;
  versionDeleted: boolean;
  heading: RefObject<HTMLHeadingElement | null>;
  comments: ReturnType<typeof useComments>;
}) {
  const client = useQueryClient();
  const { items, list, query } = comments;
  const [target, setTarget] = useState<Comment | null>(null);
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  const remove = useMutation({
    mutationFn: ({ id }: Comment) =>
      writeFeed(client, shareId, async () => {
        await requestVoid(
          `${commentsPath(shareId)}/${encodeURIComponent(id)}`,
          { method: "DELETE" },
          204,
        );
        client.setQueryData(
          query.queryKey,
          (data) =>
            data && {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                items: page.items.filter((item) => item.id !== id),
              })),
            },
        );
      }),
    onSuccess: () => {
      setTarget(null);
      setNotice({ text: "コメントを削除しました" });
    },
    onError: (error) => {
      if (!isGone(error)) return;
      // コメントだけがないのか、作品ごと閲覧できないのかを確かめる
      void refreshShared(client, shareId);
      setTarget(null);
      setNotice({ text: "このコメントはすでに削除されています" });
    },
  });
  // 押したボタンが消えるため、一覧の先頭から操作を続けられるようにする
  useEffect(() => {
    if (notice) heading.current?.focus();
  }, [notice, heading]);

  return (
    <>
      <div className="grid grid-cols-1 gap-2">
        <CommentForm
          shareId={shareId}
          versionNo={versionNo}
          versionDeleted={versionDeleted}
        />
        <div className="space-y-3">
          <p role="status" className="text-sm empty:mb-0">
            {notice?.text}
          </p>
          {list.isPending && !list.isError && <Loading />}
          {items?.length === 0 && (
            <p className="text-muted">コメントはまだありません。</p>
          )}
          {items && items.length > 0 && (
            <KeepPosition ids={items.map(({ id }) => id)}>
              <ol
                aria-label="コメントの一覧"
                className="divide-y divide-line border-y border-line"
              >
                {items.map((comment) => (
                  <CommentRow
                    key={comment.id}
                    comment={comment}
                    onDelete={() => {
                      remove.reset();
                      setNotice(null);
                      setTarget(comment);
                    }}
                  />
                ))}
              </ol>
            </KeepPosition>
          )}
          <LoadMore
            label="続きを読み込む"
            list={{
              ...list,
              // 定期的な更新の失敗は、次の更新で取り戻すため知らせない
              isError:
                list.isError && (!list.data || list.isFetchNextPageError),
            }}
          />
        </div>
        <div className="border-t border-line pt-2 text-center text-sm text-muted">
          <LegalLinks reportUrl={sharedUrl(shareId)} />
        </div>
      </div>
      {target && (
        <ConfirmDialog
          title="コメントを削除しますか"
          confirmLabel="削除する"
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(target)}
          onClose={() => setTarget(null)}
        >
          <span className="wrap-anywhere">{target.authorName}</span>
          さんのコメントを削除します。元には戻せません。
        </ConfirmDialog>
      )}
    </>
  );
}

function CommentRow({
  comment,
  onDelete,
}: {
  comment: Comment;
  onDelete: () => void;
}) {
  return (
    <li data-row={comment.id} className="py-2">
      <div className="flex flex-wrap items-center gap-x-2">
        <p className="font-semibold wrap-anywhere">{comment.authorName}</p>
        <p className="text-sm text-muted">
          <span>
            rev{comment.versionNo}
            {comment.versionDeleted && "（削除済み）"}
          </span>
          、{formatDateTime(comment.createdAt)}
        </p>
        {comment.canDelete && (
          <button
            type="button"
            className="ml-auto min-h-11 cursor-pointer px-2 text-sm font-semibold text-danger underline underline-offset-4"
            aria-label={`${comment.authorName}さんのコメントを削除する`}
            onClick={onDelete}
          >
            削除する
          </button>
        )}
      </div>
      <p className="leading-relaxed wrap-anywhere whitespace-pre-wrap">
        {comment.body}
      </p>
    </li>
  );
}
