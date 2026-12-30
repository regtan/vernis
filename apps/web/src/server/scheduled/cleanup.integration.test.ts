import {
  createExecutionContext,
  createScheduledController,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createUser, login } from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";
import worker from "../index";
import {
  clearWorks,
  contentKeys,
  count,
  createWork,
  storedKeys,
} from "../routes/test-works";
import { cleanUpAuth, cleanUpFiles } from "./cleanup";

const DAY = 24 * 60 * 60 * 1000;
let cookie: string;
let userId: string;
beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  await clearWorks();
  userId = (await createUser("alice")).id;
  cookie = (await login("alice")).cookie;
});
afterEach(() => {
  vi.restoreAllMocks();
});

test("途中の削除に失敗しても最後まで進み、次回に失敗した分を消す", async () => {
  await createWork(cookie);
  const hidden = await createWork(cookie);
  await env.DB.prepare("UPDATE work SET hidden_at = 1 WHERE id = ?")
    .bind(hidden.id)
    .run();
  const { id } = await createWork(cookie);
  await env.WORKS_BUCKET.put("削除済みの版", "<p>");
  await env.DB.prepare(
    "INSERT INTO work_version VALUES ('v2', ?, 2, '削除済みの版', 3, 1, 1)",
  )
    .bind(id)
    .run();
  for (let i = 0; i < 4; i++) await env.WORKS_BUCKET.put(`残り${i}`, "<p>");
  const active = await contentKeys("deleted_at IS NULL");
  expect(active).toHaveLength(3);

  // 投稿中のファイルを含め、保存から24時間たたないうちは何も消えない
  expect(await cleanUpFiles(env, Date.now(), 2)).toMatchObject({ deleted: 0 });
  expect(await storedKeys()).toHaveLength(8);

  let failures = 1;
  const flaky = {
    list: (options: R2ListOptions) => env.WORKS_BUCKET.list(options),
    delete: (keys: string[]) =>
      failures-- > 0
        ? Promise.reject(new Error("障害"))
        : env.WORKS_BUCKET.delete(keys),
  } as unknown as R2Bucket;
  const first = await cleanUpFiles(
    { DB: env.DB, WORKS_BUCKET: flaky },
    Date.now() + DAY,
    2,
  );
  expect(first.complete).toBe(true);
  expect(first.skipped).toBeGreaterThan(0);
  expect(first.deleted).toBeGreaterThan(0);
  const second = await cleanUpFiles(env, Date.now() + DAY, 2);
  expect(first.deleted + second.deleted).toBe(5);
  expect(await storedKeys()).toEqual(active);
});

test("期限切れの認証データだけを消し、直前に更新された記録を残す", async () => {
  const now = Date.now();
  await env.DB.prepare("DELETE FROM rate_limit").run();
  await env.DB.batch([
    ...[now, now + 1].map((expires) =>
      env.DB.prepare(
        "INSERT INTO session (id, expires_at, token, updated_at, user_id) VALUES (?1, ?2, ?1, 1, ?3)",
      ).bind(`${expires}`, expires, userId),
    ),
    ...[now, now + 1].map((expires) =>
      env.DB.prepare(
        "INSERT INTO verification (id, identifier, value, expires_at) VALUES (?1, ?1, 'x', ?2)",
      ).bind(`${expires}`, expires),
    ),
    ...[now - 60_001, now - 60_000].map((last) =>
      env.DB.prepare("INSERT INTO rate_limit VALUES (?1, ?1, 1, ?2)").bind(
        `${last}`,
        last,
      ),
    ),
  ]);
  await env.DB.prepare("INSERT INTO rate_limit VALUES ('renew','renew',1,?)")
    .bind(now - 60001)
    .run();
  const prepare = env.DB.prepare.bind(env.DB);
  vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
    const statement = prepare(sql);
    if (/DELETE FROM rate_limit/i.test(sql)) {
      const bind = statement.bind.bind(statement);
      vi.spyOn(statement, "bind").mockImplementation((...args) => {
        const bound = bind(...args);
        const run = bound.run.bind(bound);
        vi.spyOn(bound, "run").mockImplementation(async () => {
          await prepare("UPDATE rate_limit SET last_request=? WHERE id='renew'")
            .bind(now)
            .run();
          return run();
        });
        return bound;
      });
    }
    return statement;
  });
  const sessions = Number(await count("session"));
  expect(await cleanUpAuth(env, now)).toEqual({
    session: 1,
    verification: 1,
    rateLimit: 1,
  });
  expect(await count("rate_limit", `id='renew' AND last_request=${now}`)).toBe(
    1,
  );
  expect(await count("session")).toBe(sessions - 1);
  expect(await count("session", `id = '${now + 1}'`)).toBe(1);
  expect(await count("verification", `id = '${now + 1}'`)).toBe(1);
  expect(await count("rate_limit", `id = '${now - 60_000}'`)).toBe(1);
});

test("1つの表で失敗しても残りを続け、Cronから起動できる", async () => {
  await env.DB.exec("ALTER TABLE session RENAME TO session_backup");
  try {
    expect(await cleanUpAuth(env, Date.now())).toEqual({
      session: null,
      verification: expect.any(Number),
      rateLimit: expect.any(Number),
    });
  } finally {
    await env.DB.exec("ALTER TABLE session_backup RENAME TO session");
  }
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const context = createExecutionContext();
  await worker.scheduled(createScheduledController(), env);
  await waitOnExecutionContext(context);
  expect(log).toHaveBeenCalledWith(
    expect.objectContaining({ daily: "done", failed: [] }),
  );
});
