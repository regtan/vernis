import { env } from "cloudflare:workers";
import { WORK_SANDBOX } from "@vernis/shared";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createUser, login, origin } from "./auth/test-auth";
import { migrateDb, resetDb } from "./db/test-db";
import {
  clearWorks,
  contentKeys,
  createWork,
  form,
  upload,
  WORKS,
} from "./routes/test-works";

declare global {
  namespace Cloudflare {
    interface Env {
      CONTENT: Fetcher;
    }
  }
}

let cookie: string;
beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  await clearWorks();
  await createUser("alice");
  cookie = (await login("alice")).cookie;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});
const get = (key: string) =>
  env.CONTENT.fetch(`https://content.example.com/v/${key}`);

test("公開中の版だけを、隔離用のヘッダーを付けて返す", async () => {
  await upload(cookie, form("<p>作品の目印</p>"));
  const [key] = await contentKeys();
  const response = await get(key);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("<p>作品の目印</p>");
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-security-policy": `sandbox ${WORK_SANDBOX}; frame-ancestors ${origin}`,
    "content-type": "text/html; charset=utf-8",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-robots-tag": "noindex, nofollow",
    "cache-control": "private, no-store",
  });
  expect(response.headers.has("set-cookie")).toBe(false);

  await env.WORKS_BUCKET.delete(key);
  const missing = await get(key);
  expect(missing.status).toBe(404);
  expect(await missing.text()).not.toContain("目印");
});

test("削除した版、非公開の作品、不明なキーは返さない", async () => {
  const { id } = await createWork(cookie);
  await upload(cookie, form("<p>v2</p>"), `${WORKS}/${id}/versions`);
  const [v1] = await contentKeys("version_no = 1");
  const [v2] = await contentKeys("version_no = 2");
  expect((await get(v1)).status).toBe(200);
  // HTMLの削除に失敗して残っていても、配信しない
  await env.DB.prepare(
    "UPDATE work_version SET deleted_at = 1 WHERE version_no = 1",
  ).run();
  expect((await get(v1)).status).toBe(404);
  expect((await get(v2)).status).toBe(200);
  await env.DB.prepare("UPDATE work SET hidden_at = 1").run();
  expect((await get(v2)).status).toBe(404);
  expect((await get("unknown")).status).toBe(404);
});
