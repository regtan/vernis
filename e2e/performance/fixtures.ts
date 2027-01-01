import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import environments from "../../apps/web/environments.json" with {
  type: "json",
};
import { LIMITS } from "../../packages/shared/src/limits.ts";

export const { appOrigin, contentOrigin } = environments.staging;
export const dir = ".wrangler/perf";
const prefix = "負荷試験 ";
const works = "/api/v1/works";
export const counts = [50, 51, 151];
const size = 1024 * 1024;
export interface Work {
  id: string;
  shareUrl: string;
  title: string;
}
interface Inventory {
  token: string;
  pending?: string[];
  created: Work[];
}
const file = `${dir}/works.json`;
export function inventory(): Inventory {
  return existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : { token: randomUUID(), created: [] };
}
function save(data: Inventory) {
  writeFileSync(`${file}.tmp`, JSON.stringify(data), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}
export function fixture(data: Inventory, label: string) {
  const work = data.created.find(
    (w) => w.title === `${prefix + data.token} ${label}`,
  );
  if (!work) throw new Error("seedが必要です");
  return work;
}
export function shareId(w: Work) {
  const url = new URL(w.shareUrl);
  if (
    url.origin !== appOrigin ||
    url.username ||
    url.password ||
    !/^\/w\/[\w-]+$/.test(url.pathname)
  )
    throw new Error("共有先が不正です");
  return url.pathname.slice(3);
}
function checked(id: string) {
  if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error("作品IDが不正です");
  return id;
}
export function sql(data: Inventory) {
  const rows: string[] = [];
  const start = Date.now() - 1000;
  for (const n of counts) {
    const id = checked(fixture(data, String(n)).id);
    for (let i = 1; i <= n; i++)
      rows.push(
        `INSERT INTO comment (id,work_id,version_no,user_id,guest_hash,author_name,body,created_at) VALUES ('perf-${id}-${i}','${id}',1,NULL,'${randomBytes(32).toString("hex")}','ゲスト','コメント${i}',${start + i}) ON CONFLICT(id) DO NOTHING;`,
      );
  }
  return rows.join("\n");
}
async function owner() {
  const {
    VERNIS_STAGING_USERNAME: username,
    VERNIS_STAGING_PASSWORD: password,
  } = process.env;
  if (!username || !password) throw new Error("認証情報が必要です");
  const login = await fetch(`${appOrigin}/api/auth/sign-in/username`, {
    method: "POST",
    headers: { Origin: appOrigin, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  const cookie = login.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  await login.arrayBuffer();
  if (!login.ok || !cookie) throw new Error("ログイン失敗");
  return async (path: string, method = "GET", body?: FormData) => {
    const r = await fetch(appOrigin + path, {
      method,
      body,
      headers: { Origin: appOrigin, cookie },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error("所有者API失敗");
    return r.status === 204 ? null : r.json();
  };
}
async function retry<T>(task: () => Promise<T>) {
  for (let i = 0; ; i++) {
    try {
      return await task();
    } catch (error) {
      if (i >= 3) throw error;
      await sleep(500 * 2 ** i);
    }
  }
}
type Api = Awaited<ReturnType<typeof owner>>;
async function list(api: Api) {
  const result: Work[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: Work[]; nextCursor: string | null } = await retry(() =>
      api(
        works +
          "?limit=100" +
          (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""),
      ),
    );
    for (const { id, title, shareUrl } of page.items)
      if (title.startsWith(prefix))
        result.push({ id: checked(id), title, shareUrl });
    cursor = page.nextCursor;
  } while (cursor);
  return result;
}
function upload(title: string, large: boolean) {
  const bytes = large ? size : 512;
  if (bytes > LIMITS.htmlBytes) throw new Error();
  const head = "<!doctype html><title>Vernis</title><p>Performance</p><!--";
  const html =
    head +
    randomBytes(bytes)
      .toString("base64")
      .slice(0, bytes - head.length - 3) +
    "-->";
  const body = new FormData();
  body.set("title", title);
  body.set("file", new Blob([html], { type: "text/html" }), "perf.html");
  return body;
}
export async function manage(clean: boolean, yes: boolean) {
  const data = inventory();
  const api = await owner();

  const ids = new Set(data.created.map((w) => w.id));
  if (clean) {
    const targets = (await list(api)).filter((w) => ids.has(w.id));
    console.log({ targets: targets.length });
    if (yes)
      for (const w of targets) await api(`${works}/${checked(w.id)}`, "DELETE");
    return;
  }
  // 失敗時は一覧を再照合してから補充する。応答だけ失われたPOSTを重ねない。
  save(data);
  const total = await retry(async () => {
    const existing = await list(api);
    const marker = `${prefix + data.token} `;
    data.created = existing.filter(
      (w) => ids.has(w.id) || data.pending?.includes(w.title),
    );
    for (const w of data.created) ids.add(w.id);
    data.pending = [];
    save(data);
    const labels = ["1MB", ...counts.map(String)].filter(
      (label) => !data.created.some((w) => w.title === marker + label),
    );
    if (5000 - existing.length < labels.length)
      throw new Error("専用作品の空き不足");
    while (existing.length < 5000) {
      const batch = Array.from(
        { length: Math.min(10, 5000 - existing.length) },
        () => labels.shift() ?? randomUUID(),
      );
      data.pending = batch.map((label) => marker + label);
      save(data);
      const results = await Promise.allSettled(
        batch.map(async (label) => {
          const title = marker + label;
          const { id, shareUrl } = await api(
            works,
            "POST",
            upload(title, label === "1MB"),
          );
          const work = { id: checked(id), title, shareUrl };
          ids.add(work.id);
          existing.push(work);
          data.created.push(work);
        }),
      );
      save(data);
      if (results.some((r) => r.status === "rejected")) {
        await sleep(1000);

        throw new Error("再照合");
      }
    }
    data.pending = [];
    save(data);
    return existing.length;
  });
  writeFileSync(`${dir}/comments.sql`, sql(data), { mode: 0o600 });
  console.log({ total, created: data.created.length });
}
