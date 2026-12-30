import type { QueryClient } from "@tanstack/react-query";
import {
  type OwnedWorkDetail,
  ownedWorkDetailSchema,
  ownedWorkSchema,
} from "@vernis/shared";
import {
  ApiFailure,
  ConnectionFailure,
  request,
  UncertainFailure,
} from "./api";
import { errorMessage, fieldErrors } from "./messages";
import { pageQuery } from "./queries";

export const WORKS = "/api/v1/works";
export const worksQuery = pageQuery(WORKS, ownedWorkSchema);

/** 一覧と、すべての詳細を取得し直す */
export const refreshWorks = (client: QueryClient) =>
  client.invalidateQueries({
    predicate: ({ queryKey }) => String(queryKey[1]).startsWith(WORKS),
  });

/** 応答がなくても処理が済んでいることがある。重ねて送る前の確認を促す */
export async function orUncertain<T>(sending: Promise<T>, message: string) {
  try {
    return await sending;
  } catch (error) {
    if (error instanceof ConnectionFailure) throw new UncertainFailure(message);
    throw error;
  }
}

export function createWork(
  file: File,
  title: string,
): Promise<OwnedWorkDetail> {
  const body = new FormData();
  body.set("title", title);
  body.set("file", file);
  return orUncertain(
    request(WORKS, ownedWorkDetailSchema, { method: "POST", body }),
    "投稿できたか確認できませんでした。作品一覧に作品がなければ、もう一度投稿してください。",
  );
}

/** ファイルの誤りは、選択欄の近くに表示する */
export function uploadErrors(error: unknown) {
  return error instanceof ApiFailure && error.code.startsWith("FILE_")
    ? { file: errorMessage(error) }
    : fieldErrors(error);
}
