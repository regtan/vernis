import { REACTIONS, type ReactionKey } from "@vernis/shared";
import { useReactions } from "../use-reactions";
import { ErrorNotice, Loading } from "./Status";

const labels: Record<ReactionKey, string> = {
  like: "いいね",
  love: "大好き",
  fire: "すごい",
  laugh: "笑った",
  think: "考えさせられた",
  eyes: "気になる",
};

export function Reactions({ shareId }: { shareId: string }) {
  const { items, failure, loadError, reload, toggle } = useReactions(shareId);
  return (
    <section aria-labelledby="reactions" className="space-y-3">
      <h2 id="reactions" className="text-lg font-bold">
        リアクション
      </h2>
      {!items && !loadError && <Loading />}
      {loadError && <ErrorNotice error={loadError} onRetry={reload} />}
      {items && (
        <ul className="flex flex-wrap gap-2">
          {items.map(({ key, count, reacted }) => (
            <li key={key}>
              <button
                type="button"
                aria-pressed={reacted}
                aria-label={`${labels[key]} ${count}件`}
                title={labels[key]}
                className="inline-flex min-h-11 min-w-16 cursor-pointer items-center justify-center gap-2 rounded-md border border-field px-3 font-semibold tabular-nums hover:bg-surface aria-pressed:border-lacquer aria-pressed:bg-lacquer aria-pressed:text-white aria-pressed:hover:bg-lacquer-deep"
                onClick={() => toggle(key)}
              >
                <span aria-hidden="true">{REACTIONS[key]}</span>
                {count}
              </button>
            </li>
          ))}
        </ul>
      )}
      {failure ? <ErrorNotice error={failure} /> : null}
    </section>
  );
}
