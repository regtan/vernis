import { useLayoutEffect, useRef, useState } from "react";
import { useReactions } from "../use-reactions";
import { Comments, useComments } from "./Comments";
import { Reactions } from "./Reactions";
import { ShareButton } from "./ShareButton";
import { ErrorNotice } from "./Status";

export function Feedback({
  title,
  ownerName,
  shareId,
  versionNo,
  versionDeleted,
  autoRefresh,
  onAutoRefresh,
}: {
  title: string;
  ownerName: string;
  shareId: string;
  versionNo: number;
  versionDeleted: boolean;
  autoRefresh: boolean;
  onAutoRefresh: (enabled: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const reactions = useReactions(shareId);
  const total = reactions.items?.reduce((sum, item) => sum + item.count, 0);
  const heading = useRef<HTMLHeadingElement>(null);
  const comments = useComments(shareId);
  const { items, list } = comments;
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  function changePanel(next: boolean) {
    moveFocus.current = true;
    setOpen(next);
  }
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (open ? closer : opener).current?.focus();
  }, [open]);

  const counts =
    items && total !== undefined
      ? `（コメント ${items.length}件${list.hasNextPage ? "以上" : ""}、リアクション ${total}件）`
      : "";
  return (
    <>
      <div
        hidden={open}
        className="fixed right-[calc(1rem+env(safe-area-inset-right))] bottom-[calc(1rem+env(safe-area-inset-bottom))] z-10"
      >
        {!open && <ShareButton key={shareId} shareId={shareId} />}
        <button
          ref={opener}
          hidden={open}
          type="button"
          aria-label={`コメントとリアクションを開く${counts}`}
          aria-expanded={open}
          aria-controls="feedback-panel"
          onClick={() => changePanel(true)}
          className="relative grid size-14 cursor-pointer place-items-center rounded-full border-2 border-white bg-lacquer text-white shadow-lg hover:bg-lacquer-deep focus-visible:ring-4 focus-visible:ring-white focus-visible:outline-offset-4"
        >
          <svg
            aria-hidden="true"
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          >
            <path d="M6 3h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-7l-6 4v-4a3 3 0 0 1-2-3V6a3 3 0 0 1 3-3Z" />
          </svg>
          {items && items.length > 0 && (
            <span className="absolute -top-1 -right-1 rounded-full border border-lacquer bg-white px-1 text-xs font-bold text-lacquer">
              {items.length}
              {list.hasNextPage && "+"}
            </span>
          )}
        </button>
      </div>
      <section
        id="feedback-panel"
        hidden={!open}
        aria-labelledby="comments"
        className="flex min-h-32 max-h-[60dvh] flex-col bg-white sm:max-h-[48dvh]"
      >
        <div className="flex shrink-0 items-start gap-2 border-t border-line bg-surface px-2 py-1 sm:px-4">
          <button
            ref={closer}
            type="button"
            aria-label="コメントとリアクションを閉じる"
            onClick={() => changePanel(false)}
            className="order-last ml-auto grid size-11 shrink-0 cursor-pointer place-items-center rounded-md text-lacquer hover:bg-white"
          >
            <svg
              aria-hidden="true"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M5 5l14 14M19 5 5 19" />
            </svg>
          </button>
          {!reactions.loadError && (
            <Reactions items={reactions.items} toggle={reactions.toggle} />
          )}
        </div>
        <div
          data-scroll-region
          className="overflow-y-auto overscroll-contain px-4 pb-4"
        >
          {reactions.loadError && (
            <ErrorNotice
              error={reactions.loadError}
              onRetry={reactions.reload}
            />
          )}
          {reactions.failure ? <ErrorNotice error={reactions.failure} /> : null}
          <div className="flex flex-wrap items-center justify-between">
            <h2
              id="comments"
              ref={heading}
              tabIndex={-1}
              className="text-lg font-bold"
            >
              コメント
            </h2>
            <p className="mx-3 min-w-0 flex-1 text-sm text-muted wrap-anywhere max-sm:order-first max-sm:mx-0 max-sm:basis-full max-sm:pt-2">
              {title}（投稿者 {ownerName}）
            </p>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-lacquer"
                checked={autoRefresh}
                onChange={(event) => onAutoRefresh(event.target.checked)}
              />
              他の人の反応を自動で表示する
            </label>
          </div>
          <Comments
            shareId={shareId}
            versionNo={versionNo}
            versionDeleted={versionDeleted}
            heading={heading}
            comments={comments}
          />
        </div>
      </section>
    </>
  );
}
