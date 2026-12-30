import {
  LIMITS,
  optionalTitleSchema,
  parseHtmlFile,
  suggestTitle,
  titleSchema,
} from "@vernis/shared";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import type { Env } from "../env";
import { FileRejected } from "../errors";
import { logCleanupFailure } from "../logger";
import { readMultipart } from "../multipart";

const FIELD_LIMIT = 4_096;

export interface Upload {
  bytes: Uint8Array;
  title: string;
}

/** fileを1件と、任意のtitleを読む */
export async function readUpload(request: Request): Promise<Upload> {
  const parts = await readMultipart(request, ({ name }, size) => {
    if (name === "file" && size > LIMITS.htmlBytes)
      throw new FileRejected(
        "FILE_TOO_LARGE",
        "ファイルは5MB以下にしてください",
      );
    if (name !== "file" && size > FIELD_LIMIT) throw new HTTPException(400);
  });
  const [file, ...extraFiles] = parts.filter(({ name }) => name === "file");
  const [titlePart, ...extraTitles] = parts.filter(
    ({ name }) => name === "title",
  );
  if (
    file?.fileName === undefined ||
    extraFiles.length > 0 ||
    extraTitles.length > 0
  )
    throw new HTTPException(400);
  const result = parseHtmlFile(file.fileName, file.bytes);
  if (!result.ok) throw new FileRejected(result.code, result.message);
  const { title } = z.object({ title: optionalTitleSchema }).parse({
    title: titlePart && new TextDecoder().decode(titlePart.bytes),
  });
  return {
    bytes: file.bytes,
    title: title ?? titleSchema.parse(suggestTitle(result.html, file.fileName)),
  };
}

/** URLに使う、推測できない値。160ビットの乱数から作る */
export function randomKey() {
  const random = crypto.getRandomValues(new Uint8Array(20));
  return btoa(String.fromCharCode(...random))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** 残ったファイルは日次処理が回収するため、失敗しても例外を出さない */
export async function discardHtml(bucket: R2Bucket, keys: string[]) {
  try {
    if (keys.length > 0) await bucket.delete(keys);
  } catch {
    logCleanupFailure(keys.length);
  }
}

const isRegistered = async (db: D1Database, contentKey: string) =>
  (await db
    .prepare("SELECT 1 FROM work_version WHERE content_key = ?")
    .bind(contentKey)
    .first()) !== null;

/**
 * HTMLを保存してからregisterでD1に登録する。
 * 登録しなかった場合（falseか例外）は、今回保存したHTMLだけを消す
 */
export async function saveHtml(
  { DB, WORKS_BUCKET }: Pick<Env, "DB" | "WORKS_BUCKET">,
  bytes: Uint8Array,
  register: (contentKey: string) => Promise<boolean>,
) {
  const contentKey = randomKey();
  const stored = await WORKS_BUCKET.put(contentKey, bytes, {
    onlyIf: new Headers({ "If-None-Match": "*" }),
    httpMetadata: { contentType: "text/html; charset=utf-8" },
  });
  // 既存のファイルと重なった場合は、上書きも削除もしない
  if (!stored) throw new Error("保存先のキーが重複しました");
  let registered: boolean;
  try {
    registered = await register(contentKey);
  } catch (error) {
    // 応答だけが失われ、登録は済んでいることがある。
    // 確認もできなければHTMLを残し、日次処理に任せる
    registered = await isRegistered(DB, contentKey);
    if (!registered) {
      await discardHtml(WORKS_BUCKET, [contentKey]);
      throw error;
    }
  }
  if (!registered) await discardHtml(WORKS_BUCKET, [contentKey]);
  return registered;
}
