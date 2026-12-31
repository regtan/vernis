import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { SharedWork as Work } from "@vernis/shared";
import { useState } from "react";
import { ApiFailure } from "../api";
import { Button } from "../components/Button";
import { Comments } from "../components/Comments";
import { inputClass } from "../components/Field";
import { SplitLayout } from "../components/Layout";
import { Reactions } from "../components/Reactions";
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
      最新の版を見る
    </Button>
  );
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold wrap-anywhere">{work.title}</h1>
        <p className="text-muted wrap-anywhere">投稿者 {work.ownerName}</p>
      </div>
      <SplitLayout
        aside={
          <div className="space-y-8">
            <Reactions shareId={shareId} />
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-lacquer"
                checked={autoRefresh}
                onChange={(event) => setAutoRefresh(event.target.checked)}
              />
              他の人の反応を自動で表示する
            </label>
            <Comments
              shareId={shareId}
              versionNo={versionNo}
              versionDeleted={!version}
            />
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              投稿者が作った内容です。パスワードや個人情報を入力しないでください。
            </p>
            <label className="flex items-center gap-2 font-semibold">
              版
              <select
                className={inputClass}
                value={versionNo}
                onChange={(event) => select(Number(event.target.value))}
              >
                {!version && (
                  <option value={versionNo} disabled>
                    v{versionNo}（削除済み）
                  </option>
                )}
                {work.versions.toReversed().map((v) => (
                  <option key={v.versionNo} value={v.versionNo}>
                    v{v.versionNo}
                    {v.versionNo === work.latestVersionNo && "（最新）"}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {version && versionNo !== work.latestVersionNo && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-line bg-surface px-4 py-3">
              <p role="status">過去の版（v{versionNo}）を表示しています。</p>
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
            <div className="space-y-3 rounded-md border border-danger px-4 py-6">
              <p role="alert">この版（v{versionNo}）は削除されました。</p>
              {latestButton}
            </div>
          )}
        </div>
      </SplitLayout>
    </div>
  );
}
