import { env, exports } from "cloudflare:workers";
import type { OwnedWorkDetail } from "@vernis/shared";
import { origin } from "../auth/test-auth";

export const WORKS = "/api/v1/works";

export function form(
  html: string | Uint8Array<ArrayBuffer>,
  { name = "sample.html", title }: { name?: string; title?: string } = {},
) {
  const body = new FormData();
  body.set("file", new File([html], name));
  if (title !== undefined) body.set("title", title);
  return body;
}

export const upload = (cookie: string, body: FormData, path = WORKS) =>
  exports.default.fetch(origin + path, {
    method: "POST",
    headers: { Origin: origin, Cookie: cookie },
    body,
  });

export async function createWork(cookie: string, title = "作品") {
  const response = await upload(cookie, form(`<p>${title}</p>`, { title }));
  return response.json<OwnedWorkDetail>();
}

export async function storedKeys() {
  const { objects } = await env.WORKS_BUCKET.list();
  return objects.map(({ key }) => key).sort();
}
export async function clearWorks() {
  const keys = await storedKeys();
  if (keys.length > 0) await env.WORKS_BUCKET.delete(keys);
}
export async function contentKeys(where = "1") {
  const { results } = await env.DB.prepare(
    `SELECT content_key FROM work_version WHERE ${where} ORDER BY content_key`,
  ).all<{ content_key: string }>();
  return results.map((row) => row.content_key);
}
export const count = (table: string, where = "1") =>
  env.DB.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).first(
    "n",
  );
export const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;
/** 共有URLの末尾から、閲覧者向けAPIのパスを作る */
export const sharedPath = ({ shareUrl }: Pick<OwnedWorkDetail, "shareUrl">) =>
  `/api/v1/shared/${shareUrl.split("/").at(-1)}`;
