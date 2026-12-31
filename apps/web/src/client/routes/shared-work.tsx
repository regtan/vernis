import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { SharedWork as Work } from "@vernis/shared";
import { useState } from "react";
import { ApiFailure } from "../api";
import { Button } from "../components/Button";
import { Feedback } from "../components/Feedback";
import { inputClass } from "../components/Field";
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
    <div className="shared-viewer flex min-w-0 flex-1 flex-col">
      <div className="grid shrink-0 grid-cols-[1fr_auto] items-center gap-x-3 lg:grid-cols-[auto_auto_1fr_auto] px-4 py-1 text-sm">
        <h1 className="font-bold wrap-anywhere">{work.title}</h1>
        <p className="col-span-2 text-muted wrap-anywhere lg:col-span-1">
          投稿者 {work.ownerName}
        </p>
        <label className="col-start-2 row-start-1 flex items-center gap-2 font-semibold lg:col-start-4">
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
        <p className="col-span-2 text-xs text-muted lg:col-span-1">
          投稿者が作った内容です。パスワードや個人情報を入力しないでください。
        </p>
      </div>
      {version && versionNo !== work.latestVersionNo && (
        <div className="flex flex-wrap items-center shrink-0 gap-x-4 bg-surface px-4 text-sm">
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
        <div className="flex-1 space-y-3 rounded-md border border-danger px-4 py-6">
          <p role="alert">この版（v{versionNo}）は削除されました。</p>
          {latestButton}
        </div>
      )}
      <Feedback
        shareId={shareId}
        versionNo={versionNo}
        versionDeleted={!version}
        autoRefresh={autoRefresh}
        onAutoRefresh={setAutoRefresh}
      />
    </div>
  );
}
