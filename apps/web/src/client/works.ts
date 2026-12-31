import type { QueryClient } from "@tanstack/react-query";
import {
  type OwnedWorkDetail,
  ownedVersionSchema,
  ownedWorkDetailSchema,
  ownedWorkSchema,
} from "@vernis/shared";
import {
  ApiFailure,
  ConnectionFailure,
  request,
  requestVoid,
  UncertainFailure,
} from "./api";
import { errorMessage, fieldErrors } from "./messages";
import { apiQuery, pageQuery } from "./queries";

export const WORKS = "/api/v1/works";
export const worksQuery = pageQuery(WORKS, ownedWorkSchema);
const workPath = (id: string) => `${WORKS}/${encodeURIComponent(id)}` as const;
export const workQuery = (id: string) =>
  apiQuery(workPath(id), ownedWorkDetailSchema);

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
    "投稿できたか確認できませんでした。Dropsに表示されていなければ、もう一度投稿してください。",
  );
}

export function addVersion(id: string, file: File) {
  const body = new FormData();
  body.set("file", file);
  return orUncertain(
    request(`${workPath(id)}/versions`, ownedVersionSchema, {
      method: "POST",
      body,
    }),
    "revを追加できたか確認できませんでした。revの一覧に新しいrevがなければ、もう一度追加してください。",
  );
}

export const renameWork = (id: string, title: string) =>
  request(workPath(id), ownedWorkSchema, { method: "PATCH", body: { title } });

export const deleteVersion = (id: string, versionNo: number) =>
  requestVoid(
    `${workPath(id)}/versions/${versionNo}`,
    { method: "DELETE" },
    204,
  );

export const deleteWork = (id: string) =>
  requestVoid(workPath(id), { method: "DELETE" }, 204);

/** ファイルの誤りは、選択欄の近くに表示する */
export function uploadErrors(error: unknown) {
  return error instanceof ApiFailure && error.code.startsWith("FILE_")
    ? { file: errorMessage(error) }
    : fieldErrors(error);
}
