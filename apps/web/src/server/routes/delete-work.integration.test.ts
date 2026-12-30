import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createUser, login, send } from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";
import { deleteWork } from "../services/delete-work";
import {
  clearWorks,
  contentKeys,
  count,
  createWork,
  storedKeys,
  WORKS,
} from "./test-works";

const tables = ["work", "work_version", "comment", "reaction"];
let userId: string;
let cookie: string;
beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  await clearWorks();
  userId = (await createUser("alice")).id;
  cookie = (await login("alice")).cookie;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});
const remove = (id: string, as = cookie) =>
  send(`${WORKS}/${id}`, undefined, { cookie: as, method: "DELETE" });
const counts = () => Promise.all(tables.map((table) => count(table)));

test("TC-07-03 作品と関連する行、削除済みを含む全版のHTMLを消す", async () => {
  const work = await createWork(cookie);
  const kept = await createWork(cookie, "残す作品");
  await env.WORKS_BUCKET.put("deleted-version", "<p>");
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO work_version VALUES ('v2', ?, 2, 'deleted-version', 3, 1, 1)",
    ).bind(work.id),
    env.DB.prepare(
      "INSERT INTO comment VALUES ('c', ?, 2, NULL, NULL, '名前', '本文', 1)",
    ).bind(work.id),
    env.DB.prepare("INSERT INTO reaction VALUES (?, 'actor', 'like', 1)").bind(
      work.id,
    ),
  ]);
  await createUser("bob");
  const bob = (await login("bob")).cookie;
  expect((await remove(work.id, bob)).status).toBe(404);
  expect((await remove(work.id, "")).status).toBe(401);
  expect(await counts()).toEqual([2, 3, 1, 1]);
  expect(await storedKeys()).toHaveLength(3);

  const responses = await Promise.all([remove(work.id), remove(work.id)]);
  expect(responses.map(({ status }) => status).sort()).toEqual([204, 404]);
  expect(await counts()).toEqual([1, 1, 0, 0]);
  expect(await count("work", `id = '${kept.id}'`)).toBe(1);
  await vi.waitFor(async () =>
    expect(await storedKeys()).toEqual(await contentKeys()),
  );
});

test("HTMLを消せなくても削除は成立し、キーを記録しない", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { id } = await createWork(cookie);
  const [key] = await contentKeys();
  const context = createExecutionContext();
  const WORKS_BUCKET = {
    delete: () => Promise.reject(new Error(`障害: ${key}`)),
  } as unknown as R2Bucket;
  expect(
    await deleteWork({ DB: env.DB, WORKS_BUCKET }, context, id, userId),
  ).toBe(true);
  await waitOnExecutionContext(context);
  expect(await counts()).toEqual([0, 0, 0, 0]);
  expect(await storedKeys()).toEqual([key]);
  expect(log.mock.calls).toEqual([[{ cleanup: "r2_delete_failed", count: 1 }]]);
});

test("非公開の作品は、削除に失敗しても非公開のまま残り、再試行で消える", async () => {
  const { id } = await createWork(cookie);
  await env.DB.prepare("UPDATE work SET hidden_at = 1").run();
  await env.DB.exec(
    "CREATE TRIGGER fail BEFORE DELETE ON work BEGIN SELECT RAISE(ABORT, '障害'); END",
  );
  try {
    expect((await remove(id)).status).toBe(500);
  } finally {
    await env.DB.exec("DROP TRIGGER fail");
  }
  expect(await count("work", "hidden_at = 1")).toBe(1);
  expect(await storedKeys()).toHaveLength(1);
  expect((await remove(id)).status).toBe(204);
  expect(await count("work")).toBe(0);
});

test("削除済みを含む1001版を分割し、先頭の失敗後も続ける", async () => {
  const { id } = await createWork(cookie);
  await env.DB.prepare(`WITH RECURSIVE versions(n) AS (SELECT 2 UNION ALL SELECT n+1 FROM versions WHERE n<1001)
 INSERT INTO work_version SELECT 'v'||n, ?, n, 'key'||n, 3, 1, 1 FROM versions`)
    .bind(id)
    .run();
  const keys = await contentKeys();
  const context = createExecutionContext();
  const remove = vi
    .fn(async (_keys: string[]) => {})
    .mockRejectedValueOnce(new Error("障害"));
  await deleteWork(
    { DB: env.DB, WORKS_BUCKET: { delete: remove } as unknown as R2Bucket },
    context,
    id,
    userId,
  );
  await waitOnExecutionContext(context);
  const batches = remove.mock.calls.map(([batch]) => batch);
  expect(batches.map((batch) => batch.length)).toEqual([1000, 1]);
  expect(batches.flat().sort()).toEqual(keys.sort());
});
