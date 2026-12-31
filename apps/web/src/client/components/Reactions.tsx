import { REACTIONS, type ReactionKey } from "@vernis/shared";
import type { useReactions } from "../use-reactions";
import { Loading } from "./Status";

const labels: Record<ReactionKey, string> = {
  like: "いいね",
  love: "大好き",
  fire: "すごい",
  laugh: "笑った",
  think: "考えさせられた",
  eyes: "気になる",
};

export function Reactions({
  items,
  toggle,
  open,
}: Pick<ReturnType<typeof useReactions>, "items" | "toggle"> & {
  open: boolean;
}) {
  return (
    <section
      aria-labelledby="reactions"
      className={open ? "block" : "hidden sm:block"}
    >
      <h2 id="reactions" className="sr-only">
        リアクション
      </h2>
      {!items && <Loading />}
      {items && (
        <ul className="flex flex-wrap gap-1">
          {items.map(({ key, count, reacted }) => (
            <li key={key}>
              <button
                type="button"
                aria-pressed={reacted}
                aria-label={`${labels[key]} ${count}件`}
                title={labels[key]}
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-md border border-field px-1 text-sm sm:px-2 font-semibold tabular-nums hover:bg-surface aria-pressed:border-lacquer aria-pressed:bg-lacquer aria-pressed:text-white aria-pressed:hover:bg-lacquer-deep"
                onClick={() => toggle(key)}
              >
                <span aria-hidden="true">{REACTIONS[key]}</span>
                {count}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
