import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { SharedWork as Work } from "@vernis/shared";
import { useContext, useState } from "react";
import { createPortal } from "react-dom";
import { ApiFailure } from "../api";
import { Button } from "../components/Button";
import { Feedback } from "../components/Feedback";
import { HeaderSlot } from "../components/Layout";
import { ErrorNotice, Loading, NotFound } from "../components/Status";
import { WorkFrame } from "../components/WorkFrame";
import { refreshShared, sharedQuery } from "../shared";
import { usePageTitle } from "../title";
import { useFeedRefresh } from "../use-feed-refresh";

export function SharedWork() {
  const { shareId } = useParams({ from: "/w/$shareId" });
  const { data, error, isPending, isFetching, isFetchedAfterMount, refetch } =
    useQuery(sharedQuery(shareId));
  // 表示中に削除や非公開があると、前のデータが残ったまま404になる
  if (error instanceof ApiFailure && error.status === 404)
    return (
      <NotFound
        title="Dropを表示できません"
        description="Dropが削除されたか、非公開になったか、URLが間違っている可能性があります。"
      />
    );
  if (isPending || (isFetching && !isFetchedAfterMount)) return <Loading />;
  if (!data)
    return <ErrorNotice error={error} onRetry={() => void refetch()} />;
  return <Viewer key={shareId} shareId={shareId} work={data} />;
}

function Viewer({ shareId, work }: { shareId: string; work: Work }) {
  usePageTitle(work.title);
  const slot = useContext(HeaderSlot);
  const [autoRefresh, setAutoRefresh] = useState(true);
  useFeedRefresh(shareId, autoRefresh);
  const client = useQueryClient();
  // 見ている間に版が増えても、表示は切り替えない
  const [versionNo, setVersionNo] = useState(work.latestVersionNo);
  const version = work.versions.find((v) => v.versionNo === versionNo);
  const select = (next: number) => {
    setVersionNo(next);
    void refreshShared(client, shareId);
  };
  const latestButton = (
    <Button variant="secondary" onClick={() => select(work.latestVersionNo)}>
      最新のrevを見る
    </Button>
  );
  return (
    <div className="shared-viewer flex min-w-0 flex-1 flex-col">
      {slot &&
        createPortal(
          <div className="flex items-center gap-2 border-l border-line pl-2 text-sm sm:gap-4 sm:pl-4">
            <div className="min-w-0 sm:flex sm:items-center sm:gap-3">
              <h1 className="truncate font-bold" title={work.title}>
                {work.title}
              </h1>
              <p
                className="truncate text-xs text-muted sm:text-sm"
                title={work.ownerName}
              >
                <span className="sr-only">投稿者 </span>
                {work.ownerName}
              </p>
            </div>
            <label className="relative shrink-0 rounded-md has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
              <span className="sr-only" lang="en">
                rev
              </span>
              <span
                aria-hidden="true"
                className="flex min-h-11 items-center gap-1 rounded-md border border-field bg-white px-2 sm:hidden"
              >
                rev{versionNo}
                <svg
                  aria-hidden="true"
                  width="12"
                  height="12"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M3 6l5 5 5-5" />
                </svg>
              </span>
              <select
                className="min-h-11 rounded-md border border-field bg-white px-2 max-sm:absolute max-sm:inset-0 max-sm:w-full max-sm:opacity-0"
                value={versionNo}
                onChange={(event) => select(Number(event.target.value))}
              >
                {!version && (
                  <option value={versionNo} disabled>
                    rev{versionNo}（削除済み）
                  </option>
                )}
                {work.versions.toReversed().map((v) => (
                  <option key={v.versionNo} value={v.versionNo}>
                    rev{v.versionNo}
                    {v.versionNo === work.latestVersionNo && "（最新）"}
                  </option>
                ))}
              </select>
            </label>
          </div>,
          slot,
        )}
      <p className="shrink-0 bg-surface px-3 py-0.5 text-xs text-muted sm:px-4">
        <span className="sr-only sm:not-sr-only">投稿者が作った内容です。</span>
        パスワードや個人情報を入力しないでください。
      </p>
      {version && versionNo !== work.latestVersionNo && (
        <div className="flex flex-wrap items-center shrink-0 gap-x-4 bg-surface px-4 text-sm">
          <p role="status">過去のrev{versionNo}を表示しています。</p>
          {latestButton}
        </div>
      )}
      {version ? (
        <WorkFrame
          key={version.contentUrl}
          url={version.contentUrl}
          title={work.title}
        />
      ) : (
        <div className="flex-1 space-y-3 rounded-md border border-danger px-4 py-6">
          <p role="alert">rev{versionNo}は削除されました。</p>
          {latestButton}
        </div>
      )}
      <Feedback
        title={work.title}
        ownerName={work.ownerName}
        shareId={shareId}
        versionNo={versionNo}
        versionDeleted={!version}
        autoRefresh={autoRefresh}
        onAutoRefresh={setAutoRefresh}
      />
    </div>
  );
}
