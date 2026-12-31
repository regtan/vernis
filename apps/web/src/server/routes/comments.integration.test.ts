import { env, exports } from "cloudflare:workers";
import { type Comment, commentSchema, type Page } from "@vernis/shared";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import {
  avoidLimitReset,
  cookieOf,
  createUser,
  login,
  nextIp,
  send,
} from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";
import {
  codeOf,
  count,
  createWork,
  form,
  sharedPath,
  upload,
  WORKS,
} from "./test-works";

let alice: string;
let workId: string;
let comments: string;
beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  await createUser("alice");
  alice = (await login("alice")).cookie;
  const work = await createWork(alice);
  workId = work.id;
  comments = `${sharedPath(work)}/comments`;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});
const post = (cookie = "", input: object = {}) =>
  send(
    comments,
    { body: "感想", versionNo: 1, guestName: "ゲストA", ...input },
    { cookie },
  );
const list = async (cookie = "", query = "") =>
  (await send(comments + query, undefined, { cookie })).json<Page<Comment>>();
const remove = (id: string, cookie = "") =>
  send(`${comments}/${id}`, undefined, { cookie, method: "DELETE" });
async function guest() {
  const response = await post();
  return {
    cookie: cookieOf(response),
    comment: await response.json<Comment>(),
  };
}

test("ゲストは名前を、ログイン中は表示名を付けて投稿する", async () => {
  const { cookie, comment } = await guest();
  expect(comment).toMatchObject({
    authorName: "ゲストA",
    body: "感想",
    versionNo: 1,
    versionDeleted: false,
    canDelete: true,
  });
  expect(commentSchema.parse(comment)).toEqual(comment);
  const response = await post(alice, { guestName: "偽名", body: "1\n2" });
  expect(response.status).toBe(201);
  expect(response.headers.has("Set-Cookie")).toBe(false);
  const { items } = await list(cookie);
  expect(
    items.map(({ authorName, body, canDelete }) => [
      authorName,
      body,
      canDelete,
    ]),
  ).toEqual([
    ["ゲストA", "感想", true],
    ["aliceの名前", "1\n2", false],
  ]);
  expect((await list()).items.map((item) => item.canDelete)).toEqual([
    false,
    false,
  ]);
  expect((await list(alice)).items.map((item) => item.canDelete)).toEqual([
    true,
    true,
  ]);
});

test("入力の誤りを項目ごとに示し、識別子を発行しない", async () => {
  for (const [input, field] of [
    [{ body: "　" }, "body"],
    [{ body: "a".repeat(1001) }, "body"],
    [{ guestName: undefined }, "guestName"],
    [{ guestName: "a".repeat(31) }, "guestName"],
    [{ versionNo: 0 }, "versionNo"],
  ] as const) {
    const response = await post("", input);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { fields: { [field]: expect.any(String) } },
    });
    expect(response.headers.has("Set-Cookie")).toBe(false);
  }
  expect(await count("comment")).toBe(0);
});

test("同時刻でも、古い順に重複なく巡回する", async () => {
  await env.DB.batch(
    Array.from({ length: 51 }, (_, i) =>
      env.DB.prepare(
        "INSERT INTO comment VALUES (?, ?, 1, NULL, NULL, '名前', ?, ?)",
      ).bind(crypto.randomUUID(), workId, `${i}`, i < 10 ? 1 : i),
    ),
  );
  const first = await list();
  expect(first.items).toHaveLength(50);
  const second = await list(
    "",
    `?cursor=${encodeURIComponent(first.nextCursor ?? "")}`,
  );
  expect(second.nextCursor).toBeNull();
  const all = [...first.items, ...second.items];
  expect(new Set(all.map(({ id }) => id)).size).toBe(51);
  expect(all.slice(10).map(({ body }) => body)).toEqual(
    Array.from({ length: 41 }, (_, i) => `${i + 10}`),
  );
});

test("TC-17-B01 同じゲストは、作品をまたいで1分に5件まで投稿できる", async () => {
  const { cookie } = await guest();
  for (let i = 0; i < 3; i++) await post(cookie);
  const other = await createWork(alice, "別の作品");
  const fifth = await send(
    `${sharedPath(other)}/comments`,
    { body: "5件目", versionNo: 1, guestName: "ゲストA" },
    { cookie },
  );
  expect(fifth.status).toBe(201);
  const sixth = await post(cookie);
  expect(sixth.status).toBe(429);
  expect(await codeOf(sixth)).toBe("RATE_LIMITED");
  const wait = Number(sixth.headers.get("Retry-After"));
  expect(wait).toBeGreaterThan(50);
  expect(wait).toBeLessThanOrEqual(60);
  expect(await count("comment")).toBe(5);
  // 別のゲストとログイン中の人には影響しない
  expect((await post()).status).toBe(201);
  for (let i = 0; i < 6; i++) expect((await post(alice)).status).toBe(201);
  await env.DB.prepare(
    "UPDATE comment SET created_at = created_at - 60000",
  ).run();
  expect((await post(cookie)).status).toBe(201);
});

test("4件の後に2件を同時に送ると、1件だけ登録する", async () => {
  const { cookie } = await guest();
  for (let i = 0; i < 3; i++) await post(cookie);
  const responses = await Promise.all([post(cookie), post(cookie)]);
  expect(responses.map(({ status }) => status).sort()).toEqual([201, 429]);
  expect(await count("comment")).toBe(5);
});

test("TC-13-E01 他人のコメントは削除できない", async () => {
  const { cookie, comment } = await guest();
  const third = await guest();
  const { id: otherId } = await createUser("bob");
  const bob = (await login("bob")).cookie;
  expect(otherId).toBeTruthy();
  for (const as of ["", third.cookie, bob])
    expect((await remove(comment.id, as)).status).toBe(404);
  const other = await createWork(bob);
  const viaOther = await send(
    `${sharedPath(other)}/comments/${comment.id}`,
    undefined,
    { cookie: bob, method: "DELETE" },
  );
  expect(viaOther.status).toBe(404);
  expect(await count("comment")).toBe(2);
  expect((await remove(comment.id, cookie)).status).toBe(204);
  expect((await remove(comment.id, cookie)).status).toBe(404);
  // 作品の投稿者は、他人のコメントも削除できる
  expect((await remove(third.comment.id, alice)).status).toBe(204);
  expect(await count("comment")).toBe(0);
});

test("削除した版には投稿できず、既存のコメントは残る", async () => {
  await guest();
  await upload(alice, form("<p>"), `${WORKS}/${workId}/versions`);
  await send(`${WORKS}/${workId}/versions/1`, undefined, {
    cookie: alice,
    method: "DELETE",
  });
  const response = await post();
  expect(response.status).toBe(409);
  expect(await codeOf(response)).toBe("VERSION_DELETED");
  expect((await post("", { versionNo: 2 })).status).toBe(201);
  expect(
    (await list()).items.map((item) => [item.versionNo, item.versionDeleted]),
  ).toEqual([
    [1, true],
    [2, false],
  ]);
});

test("非公開の作品では、取得も投稿も削除もできない", async () => {
  const { cookie, comment } = await guest();
  await env.DB.prepare("UPDATE work SET hidden_at = 1").run();
  for (const response of [
    await send(comments, undefined, { cookie }),
    await post(cookie),
    await remove(comment.id, cookie),
  ])
    expect(response.status).toBe(404);
  expect(await count("comment")).toBe(1);
});

test("コメントの投稿と削除を、同じIPアドレスの回数制限で数える", async () => {
  await avoidLimitReset();
  const ip = nextIp();
  const input = { body: "感想", versionNo: 1, guestName: "ゲストA" };
  expect((await send(comments, input, { ip })).status).toBe(201);
  // 制限は時刻で区切られるため、残りの回数は直接使い切る
  for (let i = 0; i < 59; i++) await env.FEEDBACK_LIMITER.limit({ key: ip });
  for (const response of [
    await send(comments, input, { ip }),
    await send(`${comments}/unknown`, undefined, { ip, method: "DELETE" }),
  ]) {
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
  }
  expect(await count("comment")).toBe(1);
  expect((await send(comments, undefined, { ip })).status).toBe(200);
}, 15_000);

test("Unicodeエスケープした1000文字のコメントを受け付ける", async () => {
  const response = await exports.default.fetch(env.APP_ORIGIN + comments, {
    method: "POST",
    headers: {
      Origin: env.APP_ORIGIN,
      Cookie: alice,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ body: "あ".repeat(1000), versionNo: 1 }).replaceAll(
      "あ",
      "\\u3042",
    ),
  });
  expect(response.status).toBe(201);
  expect((await response.json<Comment>()).body).toBe("あ".repeat(1000));
});
