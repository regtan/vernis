import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { OwnedWork } from "@vernis/shared";
import { buttonClass } from "../components/Button";
import { CopyUrl } from "../components/CopyUrl";
import { LoadMore } from "../components/LoadMore";
import { linkClass } from "../components/Page";
import { Loading } from "../components/Status";
import { WorkThumbnail } from "../components/WorkThumbnail";
import { formatDateTime } from "../format";
import { usePageTitle } from "../title";
import { worksQuery } from "../works";

export function Works() {
  usePageTitle("Drops");
  const list = useInfiniteQuery(worksQuery);
  // 巡回の途中で一覧が変わると、同じ作品が2度届くことがある
  const items = list.data && [
    ...new Map(
      list.data.pages.flatMap((page) => page.items).map((w) => [w.id, w]),
    ).values(),
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-4 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 lang="en" className="text-2xl font-bold">
          Drops
        </h1>
        <Link lang="en" to="/works/new" className={buttonClass()}>
          New Drop
        </Link>
      </div>
      {list.isPending && <Loading />}
      {items?.length === 0 && (
        <p className="text-muted">Dropはまだありません。</p>
      )}
      {items && items.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {items.map((work) => (
            <WorkRow key={work.id} work={work} />
          ))}
        </ul>
      )}
      <LoadMore list={list} />
    </div>
  );
}

function WorkRow({ work }: { work: OwnedWork }) {
  return (
    <li className="py-4">
      <div className="relative grid items-start gap-4 sm:grid-cols-[14rem_minmax(0,1fr)]">
        <WorkThumbnail contentUrl={work.contentUrl} />
        <div className="min-w-0 space-y-3 wrap-anywhere">
          <div className="space-y-1">
            <h2 className="text-lg wrap-anywhere">
              <Link
                to="/works/$id"
                params={{ id: work.id }}
                className={`${linkClass} after:absolute after:top-0 after:left-0 after:aspect-[16/10] after:w-full sm:after:w-56`}
              >
                {work.title}
              </Link>
              {work.hidden && (
                <span className="ml-3 inline-block rounded-sm border border-danger px-2 text-sm font-semibold text-danger">
                  非公開
                </span>
              )}
            </h2>
            <p className="text-sm text-muted">
              コメント {work.commentCount}件、リアクション {work.reactionCount}
              件、投稿 {formatDateTime(work.createdAt)}
            </p>
          </div>
          <CopyUrl url={work.shareUrl} title={work.title} />
        </div>
      </div>
    </li>
  );
}
