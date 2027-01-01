import type { QueryClient } from "@tanstack/react-query";
import { sharedWorkSchema } from "@vernis/shared";
import { apiQuery } from "./queries";

export const sharedUrl = (shareId: string) => `${location.origin}/w/${shareId}`;

export const sharedPath = (shareId: string) =>
  `/api/v1/shared/${encodeURIComponent(shareId)}` as const;

export const sharedQuery = (shareId: string) =>
  apiQuery(sharedPath(shareId), sharedWorkSchema);

/** 作品や版がなくなっていないかを確かめ直す */
export const refreshShared = (client: QueryClient, shareId: string) =>
  client.invalidateQueries({
    queryKey: sharedQuery(shareId).queryKey,
    exact: true,
  });
