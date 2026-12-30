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

/** HTMLファイルを1件読み、残りの項目も返す */
export async function readHtmlFile(request: Request) {
  const parts = await readMultipart(request, ({ name }, size) => {
    if (name === "file" && size > LIMITS.htmlBytes)
      throw new FileRejected(
        "FILE_TOO_LARGE",
        "ファイルは5MB以下にしてください",
      );
    if (name !== "file" && size > FIELD_LIMIT) throw new HTTPException(400);
  });
  const [file, ...extra] = parts.filter(({ name }) => name === "file");
  if (file?.fileName === undefined || extra.length > 0)
    throw new HTTPException(400);
  const result = parseHtmlFile(file.fileName, file.bytes);
  if (!result.ok) throw new FileRejected(result.code, result.message);
  const { fileName, bytes } = file;
  return { fileName, bytes, html: result.html, parts };
}

/** fileを1件と、任意のtitleを読む */
export async function readUpload(request: Request): Promise<Upload> {
  const { fileName, bytes, html, parts } = await readHtmlFile(request);
  const [titlePart, ...extra] = parts.filter(({ name }) => name === "title");
  if (extra.length > 0) throw new HTTPException(400);
  const { title } = z.object({ title: optionalTitleSchema }).parse({
    title: titlePart && new TextDecoder().decode(titlePart.bytes),
  });
  return {
    bytes,
    title: title ?? titleSchema.parse(suggestTitle(html, fileName)),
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
  const batchSize = 1000;
  for (let start = 0; start < keys.length; start += batchSize) {
    const batch = keys.slice(start, start + batchSize);
    try {
      await bucket.delete(batch);
    } catch {
      logCleanupFailure(batch.length);
    }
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
