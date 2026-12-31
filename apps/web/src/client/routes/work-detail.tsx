import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import {
  LIMITS,
  type OwnedVersion,
  type OwnedWorkDetail,
  titleSchema,
} from "@vernis/shared";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { ApiFailure } from "../api";
import { Button } from "../components/Button";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { CopyUrl } from "../components/CopyUrl";
import { Field } from "../components/Field";
import { Form } from "../components/Form";
import {
  fileField,
  HtmlUpload,
  type SelectedHtml,
} from "../components/HtmlUpload";
import { linkClass } from "../components/Page";
import { ErrorNotice, Loading, NotFound, Success } from "../components/Status";
import { formatBytes, formatDateTime } from "../format";
import { usePageTitle } from "../title";
import {
  addVersion,
  deleteVersion,
  deleteWork,
  refreshWorks,
  renameWork,
  uploadErrors,
  WORKS,
  workQuery,
} from "../works";

const titleForm = z.object({ title: titleSchema });
const versionForm = z.object({ file: fileField });

interface SectionProps {
  work: OwnedWorkDetail;
  /** 同じ作品への操作が重ならないよう、どれかの処理中はすべて止める */
  busy: boolean;
}
const mutationKey = (id: string) => ["work", id];

export function WorkDetail() {
  const { id } = useParams({ from: "/protected/works/$id" });
  usePageTitle("Edit Drop");
  const detail = useQuery(workQuery(id));
  const busy = useIsMutating({ mutationKey: mutationKey(id) }) > 0;
  // 表示中に別の画面で削除されると、前のデータが残ったまま404になる
  if (detail.error instanceof ApiFailure && detail.error.status === 404)
    return (
      <NotFound
        title="Dropが見つかりません"
        description="削除されたか、URLが間違っている可能性があります。"
      />
    );
  const work = detail.data;
  return (
    <div className="mx-auto max-w-2xl space-y-8 py-4 sm:py-8">
      <div className="space-y-3">
        <Link to="/works" className={`inline-block ${linkClass}`}>
          Dropsへ戻る
        </Link>
        <h1 lang="en" className="text-2xl font-bold">
          Edit Drop
        </h1>
      </div>
      {detail.isPending && <Loading />}
      {detail.isError && (
        <ErrorNotice
          error={detail.error}
          onRetry={() => void detail.refetch()}
        />
      )}
      {work && (
        <>
          {work.hidden && (
            <p className="rounded-md border border-danger px-4 py-3 leading-relaxed">
              このDropは、運営者が非公開にしています。共有URLを開いても表示されません。
            </p>
          )}
          <CopyUrl url={work.shareUrl} title={work.title} showUrl />
          <TitleSection work={work} busy={busy} />
          <VersionSection work={work} busy={busy} />
          <AddVersionSection work={work} busy={busy} />
          <DeleteSection work={work} busy={busy} />
        </>
      )}
    </div>
  );
}

const sectionClass = "space-y-5 border-t border-line pt-6";

function TitleSection({ work, busy }: SectionProps) {
  const client = useQueryClient();
  const [saved, setSaved] = useState(false);
  return (
    <section aria-labelledby="title" className={sectionClass}>
      <h2 id="title" className="text-xl font-bold">
        タイトル
      </h2>
      <Form
        schema={titleForm}
        mutationKey={mutationKey(work.id)}
        disabled={busy}
        submitLabel="保存する"
        pendingLabel="保存中"
        submit={async ({ title }) => {
          setSaved(false);
          try {
            await renameWork(work.id, title);
          } finally {
            await refreshWorks(client);
          }
          setSaved(true);
        }}
      >
        {(errors, pending) => (
          <Field
            label="Dropのタイトル"
            name="title"
            hint={`${LIMITS.titleChars}文字まで`}
            defaultValue={work.title}
            readOnly={pending}
            onChange={() => setSaved(false)}
            error={errors.title}
          />
        )}
      </Form>
      {saved && <Success>タイトルを保存しました。</Success>}
    </section>
  );
}

function VersionSection({ work, busy }: SectionProps) {
  const client = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  const [target, setTarget] = useState<OwnedVersion | null>(null);
  const [deleted, setDeleted] = useState<number | null>(null);
  const remove = useMutation({
    mutationKey: mutationKey(work.id),
    mutationFn: (versionNo: number) => deleteVersion(work.id, versionNo),
    // 失敗しても、別の画面の操作で状態が変わっていることがある
    onSettled: () => refreshWorks(client),
    onSuccess: (_, versionNo) => {
      setTarget(null);
      setDeleted(versionNo);
    },
    onError: (error) => {
      // 再試行しても結果が変わらないため、最新の一覧へ戻す
      if (error instanceof ApiFailure && [404, 409].includes(error.status))
        setTarget(null);
    },
  });
  // 押したボタンが消えるため、一覧の先頭から操作を続けられるようにする
  useEffect(() => {
    if (deleted !== null) heading.current?.focus();
  }, [deleted]);
  const active = work.versions.filter((version) => !version.deleted);
  const gone =
    remove.error instanceof ApiFailure && remove.error.status === 404;
  return (
    <section aria-labelledby="versions" className={sectionClass}>
      <h2
        id="versions"
        ref={heading}
        tabIndex={-1}
        lang="en"
        className="text-xl font-bold"
      >
        rev
      </h2>
      {deleted !== null && <Success>rev{deleted}を削除しました。</Success>}
      {remove.isError &&
        !target &&
        (gone ? (
          <p
            role="alert"
            className="rounded-md border border-danger px-4 py-3 leading-relaxed"
          >
            このrevはすでに削除されています。最新のrevはrev
            {work.latestVersionNo}
            です。
          </p>
        ) : (
          <ErrorNotice error={remove.error} />
        ))}
      <ul className="divide-y divide-line border-y border-line">
        {work.versions.toReversed().map((version) => (
          <li
            key={version.versionNo}
            className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3"
          >
            <div className="grow">
              <p className="font-semibold">
                rev{version.versionNo}
                {version.versionNo === work.latestVersionNo && (
                  <span className="ml-3 font-normal">最新</span>
                )}
                {version.deleted && (
                  <span className="ml-3 font-normal">削除済み</span>
                )}
              </p>
              <p className="text-sm text-muted">
                {formatDateTime(version.createdAt)}、
                {formatBytes(version.byteSize)}
              </p>
            </div>
            {!version.deleted && active.length > 1 && (
              <Button
                variant="secondary"
                disabled={busy}
                aria-label={`rev${version.versionNo}を削除する`}
                onClick={() => {
                  remove.reset();
                  setDeleted(null);
                  setTarget(version);
                }}
              >
                削除する
              </Button>
            )}
          </li>
        ))}
      </ul>
      {active.length === 1 && (
        <p>
          最後のrevは削除できません。公開をやめるには、Dropを削除してください。
        </p>
      )}
      {target && (
        <ConfirmDialog
          title={`rev${target.versionNo}を削除しますか`}
          confirmLabel="削除する"
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(target.versionNo)}
          onClose={() => setTarget(null)}
        >
          このrevは表示できなくなります。元には戻せません。このrevへのコメントは残ります。
        </ConfirmDialog>
      )}
    </section>
  );
}

function AddVersionSection({ work, busy }: SectionProps) {
  const client = useQueryClient();
  const [selected, setSelected] = useState<SelectedHtml | null>(null);
  const [added, setAdded] = useState<number | null>(null);
  const full =
    work.versions.filter((version) => !version.deleted).length >=
    LIMITS.activeVersionsPerWork;
  return (
    <section aria-labelledby="add-version" className={sectionClass}>
      <h2 id="add-version" className="text-xl font-bold">
        revを追加する
      </h2>
      <p>共有URLは変わりません。追加したrevが最新として表示されます。</p>
      {full && (
        <p>
          revが上限の{LIMITS.activeVersionsPerWork}
          個に達しています。追加するには、不要なrevを削除してください。
        </p>
      )}
      <Form
        schema={versionForm}
        mutationKey={mutationKey(work.id)}
        disabled={busy || full}
        submitLabel="revを追加する"
        pendingLabel="送信中"
        toFieldErrors={uploadErrors}
        submit={async () => {
          if (!selected) return;
          setAdded(null);
          let versionNo: number;
          try {
            ({ versionNo } = await addVersion(work.id, selected.file));
          } finally {
            await refreshWorks(client);
          }
          setSelected(null);
          setAdded(versionNo);
        }}
      >
        {(errors) => (
          <HtmlUpload
            selected={selected}
            disabled={busy || full}
            error={errors.file}
            onSelect={(next) => {
              setSelected(next);
              setAdded(null);
            }}
          />
        )}
      </Form>
      {added !== null && <Success>rev{added}を追加しました。</Success>}
    </section>
  );
}

function DeleteSection({ work, busy }: SectionProps) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationKey: mutationKey(work.id),
    mutationFn: () => deleteWork(work.id),
    onSuccess: async () => {
      // 削除した作品が、一覧に一瞬でも残って見えないようにする
      client.removeQueries({ queryKey: ["api", WORKS] });
      await navigate({ to: "/works" });
      client.removeQueries({ queryKey: workQuery(work.id).queryKey });
    },
    // 応答がなくても削除は済んでいることがある
    onError: () => refreshWorks(client),
  });
  return (
    <section aria-labelledby="delete" className={sectionClass}>
      <h2 id="delete" className="text-xl font-bold">
        Dropを削除する
      </h2>
      <p>すべてのrev、コメント、リアクションが消えます。</p>
      <Button
        variant="danger"
        disabled={busy}
        onClick={() => {
          remove.reset();
          setOpen(true);
        }}
      >
        Dropを削除する
      </Button>
      {open && (
        <ConfirmDialog
          title="Dropを削除しますか"
          confirmLabel="削除する"
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate()}
          onClose={() => setOpen(false)}
        >
          <span className="wrap-anywhere">「{work.title}」</span>
          を削除します。すべてのrev、コメント、リアクションが消え、共有URLも使えなくなります。元には戻せません。
        </ConfirmDialog>
      )}
    </section>
  );
}
