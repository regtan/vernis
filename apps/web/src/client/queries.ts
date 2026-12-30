import { QueryClient, queryOptions } from "@tanstack/react-query";
import type { z } from "zod";
import { ConnectionFailure, request } from "./api";

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // 4xxは再試行しても結果が変わらない
        retry: (count, error) =>
          error instanceof ConnectionFailure && count < 1,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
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
