import { useQueryClient } from "@tanstack/react-query";
import { LIMITS } from "@vernis/shared";
import { useEffect } from "react";
import { cancelFeed, commentsQuery, refreshFeed } from "./feedback";
import { refreshShared } from "./shared";

/** 表示している間だけ、コメントとリアクションを定期的に取り直す */
export function useFeedRefresh(shareId: string) {
  const client = useQueryClient();
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        await refreshFeed(client, shareId);
      } finally {
        refreshing = false;
      }
    };
    const start = () => {
      timer = setInterval(refresh, LIMITS.feedRefreshMs);
    };
    const onVisibilityChange = () => {
      clearInterval(timer);
      if (document.visibilityState === "hidden") {
        // 最初の取得は止めない。止めると、戻ったときに何も表示できない
        if (client.getQueryData(commentsQuery(shareId).queryKey))
          cancelFeed(client, shareId);
        return;
      }
      void refresh();
      void refreshShared(client, shareId);
      start();
    };
    if (document.visibilityState !== "hidden") start();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [client, shareId]);
}
