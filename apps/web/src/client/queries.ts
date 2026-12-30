import {
  infiniteQueryOptions,
  MutationCache,
  QueryCache,
  QueryClient,
  queryOptions,
} from "@tanstack/react-query";
import { pageSchema } from "@vernis/shared";
import type { z } from "zod";
import { ApiFailure, ConnectionFailure, request } from "./api";

/** onUnauthenticated: 表示中にセッションが切れたときに呼ぶ */
export function createQueryClient(onUnauthenticated: () => void = () => {}) {
  const onError = (error: unknown) => {
    if (error instanceof ApiFailure && error.status === 401)
      onUnauthenticated();
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        // 4xxは再試行しても結果が変わらない
        retry: (count, error) =>
          error instanceof ConnectionFailure && count < 1,
        refetchOnWindowFocus: false,
        // 標準では、通信が切れている間は失敗にならず、待ち続ける
        networkMode: "always",
        refetchOnReconnect: true,
      },
      mutations: { retry: false, networkMode: "always" },
    },
  });
}

/** キーに取得先を含め、画面を離れたら通信を中断する */
export function apiQuery<Schema extends z.ZodType>(
  path: `/api/${string}`,
  schema: Schema,
) {
  return queryOptions({
    queryKey: ["api", path],
    queryFn: ({ signal }) => request(path, schema, { signal }),
  });
}

/** cursorで続きを取得する一覧 */
export function pageQuery<Item extends z.ZodType>(
  path: `/api/${string}`,
  item: Item,
) {
  return paginatedQuery(path, pageSchema(item));
}

export function paginatedQuery<
  Schema extends z.ZodType<{ nextCursor: string | null }>,
>(path: `/api/${string}`, schema: Schema) {
  return infiniteQueryOptions({
    queryKey: ["api", path, "pages"],
    queryFn: ({ signal, pageParam }) =>
      request(
        pageParam ? `${path}?cursor=${encodeURIComponent(pageParam)}` : path,
        schema,
        { signal },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}
