import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  createdInvitationSchema,
  type Invitation,
  type InvitationStatus,
  invitationSchema,
  LIMITS,
} from "@vernis/shared";
import { useState } from "react";
import { ApiFailure, request, requestVoid } from "../api";
import { Button } from "../components/Button";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ErrorNotice, Loading } from "../components/Status";
import { formatDateTime } from "../format";
import { pageQuery } from "../queries";
import { usePageTitle } from "../title";

const PATH = "/api/v1/invitations";
const listQuery = pageQuery(PATH, invitationSchema);
const statusLabels: Record<InvitationStatus, string> = {
  unused: "未使用",
  used: "使用済み",
  revoked: "取消済み",
  expired: "期限切れ",
};

export function Invitations() {
  usePageTitle("招待コード");
  const client = useQueryClient();
  const list = useInfiniteQuery(listQuery);
  const refresh = () =>
    client.invalidateQueries({ queryKey: listQuery.queryKey });
  const issue = useMutation({
    mutationFn: () =>
      request(PATH, createdInvitationSchema, { method: "POST" }),
    // 失敗しても発行済みのことがあるため、必ず一覧を確かめる
    onSettled: refresh,
    // コードの本体を、画面を離れた後まで残さない
    gcTime: 0,
  });
  const [target, setTarget] = useState<Invitation | null>(null);
  const revoke = useMutation({
    mutationFn: ({ id }: Invitation) =>
      requestVoid(`${PATH}/${id}`, { method: "DELETE" }),
    onSuccess: () => setTarget(null),
    onSettled: refresh,
  });

  const items = list.data?.pages.flatMap((page) => page.items);
  const unused = items?.filter(({ status }) => status === "unused").length ?? 0;
  const full = unused >= LIMITS.activeInvitationsPerUser;
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-4 sm:py-8">
      <h1 className="text-2xl font-bold">招待コード</h1>
      <p className="leading-relaxed">
        1つのコードで1人が登録できます。有効期限は{LIMITS.invitationDays}
        日間です。未使用のコードは{LIMITS.activeInvitationsPerUser}
        個まで持てます。
      </p>
      {issue.data && (
        <IssuedCode code={issue.data.code} onClose={() => issue.reset()} />
      )}
      {issue.isError &&
        (issue.error instanceof ApiFailure ? (
          <ErrorNotice error={issue.error} />
        ) : (
          <p
            role="alert"
            className="rounded-md border border-danger px-4 py-3 leading-relaxed"
          >
            発行できたか確認できませんでした。一覧に新しいコードがあれば、取り消してから発行し直してください。
          </p>
        ))}
      <div className="space-y-2">
        <Button
          disabled={issue.isPending || full || !items}
          onClick={() => issue.mutate()}
        >
          {issue.isPending ? "発行しています" : "招待コードを発行する"}
        </Button>
        {full && (
          <p>
            未使用のコードが上限に達しています。発行するには、不要なコードを取り消してください。
          </p>
        )}
      </div>
      <section aria-labelledby="issued" className="space-y-3">
        <h2 id="issued" className="text-xl font-bold">
          発行したコード
        </h2>
        {list.isPending && <Loading />}
        {list.isError && (
          <ErrorNotice error={list.error} onRetry={() => void list.refetch()} />
        )}
        {items?.length === 0 && (
          <p className="text-muted">発行したコードはありません。</p>
        )}
        {items && items.length > 0 && (
          <ul className="divide-y divide-line border-y border-line">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3"
              >
                <div className="grow">
                  <p className="font-semibold">
                    末尾 {item.codeHint}
                    <span className="ml-3 font-normal">
                      {statusLabels[item.status]}
                    </span>
                  </p>
                  <p className="text-sm text-muted">
                    発行 {formatDateTime(item.createdAt)}、期限{" "}
                    {formatDateTime(item.expiresAt)}
                  </p>
                </div>
                {item.status === "unused" && (
                  <Button
                    variant="secondary"
                    aria-label={`末尾 ${item.codeHint} を取り消す`}
                    onClick={() => {
                      revoke.reset();
                      setTarget(item);
                    }}
                  >
                    取り消す
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {list.hasNextPage && (
          <Button
            variant="secondary"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            {list.isFetchingNextPage ? "読み込んでいます" : "続きを表示"}
          </Button>
        )}
      </section>
      {target && (
        <ConfirmDialog
          title="招待コードを取り消しますか"
          confirmLabel="取り消す"
          pending={revoke.isPending}
          error={revoke.error}
          onConfirm={() => revoke.mutate(target)}
          onClose={() => setTarget(null)}
        >
          末尾 {target.codeHint}{" "}
          のコードでは登録できなくなります。元には戻せません。
        </ConfirmDialog>
      )}
    </div>
  );
}

function IssuedCode({ code, onClose }: { code: string; onClose: () => void }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section
      aria-label="発行した招待コード"
      className="space-y-4 rounded-md border-2 border-lacquer p-4"
    >
      <p>
        <code className="font-mono text-lg font-semibold break-all select-all">
          {code}
        </code>
      </p>
      <p>このコードは、閉じると二度と表示できません。今コピーしてください。</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void copy()}>コピーする</Button>
        <Button variant="secondary" onClick={onClose}>
          閉じる
        </Button>
        <span role="status">
          {copied === true && "コピーしました"}
          {copied === false &&
            "コピーできませんでした。コードを選択してコピーしてください"}
        </span>
      </div>
    </section>
  );
}
