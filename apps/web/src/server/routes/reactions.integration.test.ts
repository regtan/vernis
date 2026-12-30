import { env } from "cloudflare:workers";
import { REACTIONS, type ReactionSummary } from "@vernis/shared";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { cookieOf, createUser, login, send } from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";
import { codeOf, count, createWork, sharedPath } from "./test-works";

let alice: string;
let reactions: string;
beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  await createUser("alice");
  alice = (await login("alice")).cookie;
  reactions = `${sharedPath(await createWork(alice))}/reactions`;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});
const change = (method: "PUT" | "DELETE", key: string, cookie = "") =>
  send(`${reactions}/${key}`, undefined, { cookie, method });
const get = (cookie = "") => send(reactions, undefined, { cookie });
/** 6種類そろっていることを確かめ、付いている種類だけを返す */
async function summary(response: Response) {
  expect(response.status).toBe(200);
  const all = await response.json<ReactionSummary[]>();
  expect(all.map(({ key }) => key)).toEqual(Object.keys(REACTIONS));
  return Object.fromEntries(
    all
      .filter(({ count }) => count > 0)
      .map(({ key, count, reacted }) => [key, [count, reacted]]),
  );
}

test("利用者とゲストが付けた件数と、本人の状態を返す", async () => {
  expect(await summary(await get())).toEqual({});
  const first = await change("PUT", "like");
  const guest = cookieOf(first);
  expect(guest).toMatch(/^__Host-vernis_guest=/);
  expect(await summary(first)).toEqual({ like: [1, true] });
  expect(await summary(await change("PUT", "fire", guest))).toEqual({
    like: [1, true],
    fire: [1, true],
  });
  expect(await summary(await change("PUT", "like", alice))).toEqual({
    like: [2, true],
    fire: [1, false],
  });
  const visitor = await get();
  expect(visitor.headers.has("Set-Cookie")).toBe(false);
  const text = await visitor.clone().text();
  expect(text).not.toMatch(/g:|u:/);
  expect(await summary(visitor)).toEqual({
    like: [2, false],
    fire: [1, false],
  });
});

test("取り消しを再送しても、他人の件数は変わらない", async () => {
  const guest = cookieOf(await change("PUT", "like"));
  await change("PUT", "like", alice);
  for (let i = 0; i < 2; i++)
    expect(await summary(await change("DELETE", "like", guest))).toEqual({
      like: [1, false],
    });
  // 識別子のない人の取り消しでは、識別子を発行しない
  const unknown = await change("DELETE", "like");
  expect(unknown.headers.has("Set-Cookie")).toBe(false);
  expect(await summary(unknown)).toEqual({ like: [1, false] });
});

test("TC-14-E01 対象外の種類を断る", async () => {
  for (const key of ["💩", "LIKE", "toString"]) {
    const response = await change("PUT", encodeURIComponent(key));
    expect(response.status).toBe(400);
    expect(response.headers.has("Set-Cookie")).toBe(false);
    expect(await codeOf(response)).toBe("VALIDATION_ERROR");
  }
  expect(await count("reaction")).toBe(0);
});

test("TC-19-E06 同じ操作を同時に10回送っても1件になる", async () => {
  const guest = cookieOf(await change("PUT", "fire"));
  const responses = await Promise.all(
    Array.from({ length: 10 }, () => change("PUT", "like", guest)),
  );
  for (const response of responses) expect(response.status).toBe(200);
  expect(await count("reaction", "emoji = 'like'")).toBe(1);
  expect(await summary(await get(guest))).toEqual({
    like: [1, true],
    fire: [1, true],
  });
});

test("閲覧できない作品と障害を、0件と区別する", async () => {
  const guest = cookieOf(await change("PUT", "like"));
  await env.DB.prepare("UPDATE work SET hidden_at = 1").run();
  for (const response of [
    await get(guest),
    await change("PUT", "fire", guest),
    await change("DELETE", "like", guest),
  ])
    expect(response.status).toBe(404);
  expect(await count("reaction")).toBe(1);
  await env.DB.prepare("UPDATE work SET hidden_at = NULL").run();
  await env.DB.exec("ALTER TABLE reaction RENAME TO reaction_backup");
  try {
    expect((await get(guest)).status).toBe(500);
  } finally {
    await env.DB.exec("ALTER TABLE reaction_backup RENAME TO reaction");
  }
});
