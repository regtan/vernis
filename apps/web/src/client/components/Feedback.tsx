import { useRef, useState } from "react";
import { useReactions } from "../use-reactions";
import { Comments, useComments } from "./Comments";
import { Reactions } from "./Reactions";
import { ErrorNotice } from "./Status";

export function Feedback({
  shareId,
  versionNo,
  versionDeleted,
  autoRefresh,
  onAutoRefresh,
}: {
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
  return (
    <>
      <div
        data-feedback-bar
        className="shrink-0 border-t border-line bg-surface px-4 py-1"
      >
        {reactions.loadError && (
          <ErrorNotice error={reactions.loadError} onRetry={reactions.reload} />
        )}
        {reactions.failure ? <ErrorNotice error={reactions.failure} /> : null}
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            aria-expanded={open}
            aria-controls="feedback-panel"
            onClick={() => setOpen(!open)}
            className="inline-flex min-h-11 max-w-full shrink-0 cursor-pointer items-center gap-1 rounded-md border border-field bg-white px-3 text-sm font-semibold text-lacquer hover:underline"
          >
            <span>
              コメント
              {items && ` ${items.length}件${list.hasNextPage ? "以上" : ""}`}
              {items && total !== undefined && (
                <span className="sm:hidden">、リアクション {total}件</span>
              )}
            </span>
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className={open ? "rotate-180" : undefined}
            >
              <path d="M3 10l5-5 5 5" />
            </svg>
          </button>
          {!reactions.loadError && (
            <Reactions
              open={open}
              items={reactions.items}
              toggle={reactions.toggle}
            />
          )}
        </div>
      </div>
      <section
        data-scroll-region
        id="feedback-panel"
        hidden={!open}
        aria-labelledby="comments"
        className="min-h-32 max-h-[60dvh] overflow-y-auto overscroll-contain bg-white px-4 pb-4 sm:max-h-[48dvh]"
      >
        <div className="flex flex-wrap items-center justify-between">
          <h2
            id="comments"
            ref={heading}
            tabIndex={-1}
            className="text-lg font-bold"
          >
            コメント
          </h2>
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
      </section>
    </>
  );
}
