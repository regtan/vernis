import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactionKey, ReactionSummary } from "@vernis/shared";
import { useReducer, useRef, useState } from "react";
import { ApiFailure, request } from "./api";
import {
  isGone,
  reactionsPath,
  reactionsQuery,
  reactionsSchema,
  writeFeed,
} from "./feedback";
import { refreshShared } from "./shared";

type Choice = { on: boolean };

/** 確定した件数に、まだ送り終えていない希望の状態を重ねる */
function overlay(items: ReactionSummary[], wanted: Map<ReactionKey, Choice>) {
  return items.map((item) => {
    const reacted = wanted.get(item.key)?.on ?? item.reacted;
    const change = Number(reacted) - Number(item.reacted);
    return { ...item, reacted, count: item.count + change };
  });
}

/** 押した直後に表示を変え、変更は1件ずつ送って確定した件数に合わせる */
export function useReactions(shareId: string) {
  const client = useQueryClient();
  const query = useQuery(reactionsQuery(shareId));
  const { queryKey } = reactionsQuery(shareId);
  const path = reactionsPath(shareId);
  const wanted = useRef(new Map<ReactionKey, Choice>());
  const sending = useRef(false);
  const [, update] = useReducer((count: number) => count + 1, 0);
  const [failure, setFailure] = useState<unknown>(null);

  async function send(key: ReactionKey, choice: Choice) {
    try {
      const items = await request(`${path}/${key}`, reactionsSchema, {
        method: choice.on ? "PUT" : "DELETE",
      });
      client.setQueryData(queryKey, items);
    } catch (error) {
      // 同じ値に戻った場合も、送信後の操作は別の希望として残す
      if (wanted.current.get(key) === choice) wanted.current.delete(key);
      setFailure(error);
      if (isGone(error)) void refreshShared(client, shareId);
      // 応答がなくても変更は済んでいることがあるため、件数を確かめる
      if (!(error instanceof ApiFailure))
        await request(path, reactionsSchema).then(
          (items) => client.setQueryData(queryKey, items),
          () => {},
        );
    }
    update();
  }

  /** 希望と確定した状態が一致するまで送る。連打の途中の状態は送らない */
  async function sendAll() {
    for (;;) {
      const items = client.getQueryData(queryKey);
      const next = [...wanted.current].find(
        ([key, { on }]) =>
          items?.find((item) => item.key === key)?.reacted !== on,
      );
      if (!next) break;
      await send(...next);
    }
    wanted.current.clear();
    sending.current = false;
  }

  const items = query.data && overlay(query.data, wanted.current);
  return {
    items,
    failure,
    loadError: query.data ? null : query.error,
    reload: () => void query.refetch(),
    toggle(key: ReactionKey) {
      const shown = items?.find((item) => item.key === key);
      if (!shown) return;
      setFailure(null);
      wanted.current.set(key, { on: !shown.reacted });
      update();
      if (sending.current) return;
      sending.current = true;
      void writeFeed(client, shareId, sendAll);
    },
  };
}
