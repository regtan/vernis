import { env, exports } from "cloudflare:workers";
import type { CreatedInvitation, Invitation, Page } from "@vernis/shared";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createUser, login, origin, PASSWORD, send } from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";

const PATH = "/api/v1/invitations";
let alice: string;
let bob: string;
beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  await createUser("alice");
  await createUser("bob");
  alice = (await login("alice")).cookie;
  bob = (await login("bob")).cookie;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

const issue = (cookie: string) =>
  send(PATH, undefined, { cookie, method: "POST" });
const issued = async (cookie: string) =>
  (await issue(cookie)).json<CreatedInvitation>();
const list = async (cookie: string, query = "") =>
  (await send(`${PATH}${query}`, undefined, { cookie })).json<
    Page<Invitation>
  >();
const revoke = (cookie: string, id: string) =>
  send(`${PATH}/${id}`, undefined, { cookie, method: "DELETE" });
const rows = async () =>
  (await env.DB.prepare("SELECT * FROM invitation ORDER BY id").all()).results;

test("未ログインは401、Origin違反は403になり、何も変えない", async () => {
  const { id } = await issued(alice);
  const before = await rows();
  expect((await send(PATH)).status).toBe(401);
  expect((await issue("")).status).toBe(401);
  expect((await revoke("", id)).status).toBe(401);
  for (const [path, method] of [
    [PATH, "POST"],
    [`${PATH}/${id}`, "DELETE"],
  ]) {
    const response = await exports.default.fetch(origin + path, {
      method,
      headers: { Cookie: alice, Origin: "https://evil.example.com" },
    });
    expect(response.status).toBe(403);
  }
  expect(await rows()).toEqual(before);
});

test("TC-05-B01 5個目は発行でき、6個目は上限で断る", async () => {
  for (let i = 0; i < 5; i++) expect((await issue(alice)).status).toBe(201);
  const response = await issue(alice);
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({
    error: { code: "INVITATION_LIMIT" },
  });
  expect((await list(alice)).items).toHaveLength(5);
  expect((await issue(bob)).status).toBe(201);
});

test("コードは発行の応答にだけ含め、一覧は本人の分だけを新しい順に返す", async () => {
  const first = await issued(alice);
  await issued(bob);
  await env.DB.prepare(
    "UPDATE invitation SET created_at = created_at - 1000",
  ).run();
  const second = await issued(alice);
  expect(second.code).toMatch(/^[0-9A-Z-]{23}$/);
  expect(second.code.endsWith(second.codeHint)).toBe(true);
  const page = await list(alice);
  expect(page.items.map(({ id }) => id)).toEqual([second.id, first.id]);
  expect(JSON.stringify(page)).not.toContain(second.code);
  expect(Object.keys(page.items[0]).sort()).toEqual([
    "codeHint",
    "createdAt",
    "expiresAt",
    "id",
    "status",
  ]);
  const head = await list(alice, "?limit=1");
  expect(head.items).toEqual([page.items[0]]);
  const tail = await list(
    alice,
    `?limit=1&cursor=${encodeURIComponent(head.nextCursor ?? "")}`,
  );
  expect(tail).toEqual({
    items: [page.items[1]],
    nextCursor: null,
    available: 3,
  });
});

test("他人の取り消しは404、取り消しと登録が競合しても片方だけが成立する", async () => {
  const { id, code } = await issued(alice);
  const before = await rows();
  expect((await revoke(bob, id)).status).toBe(404);
  expect((await revoke(alice, "unknown")).status).toBe(404);
  expect(await rows()).toEqual(before);
  const [revoked, signup] = await Promise.all([
    revoke(alice, id),
    send("/api/v1/signup", {
      invitationCode: code,
      username: "carol",
      password: PASSWORD,
      displayName: "キャロル",
      email: "carol@example.com",
    }),
  ]);
  expect([
    [204, 400],
    [404, 201],
  ]).toContainEqual([revoked.status, signup.status]);
  const [row] = await rows();
  expect(row.used_at === null).toBe(signup.status === 400);
  expect(row.revoked_at === null).toBe(revoked.status === 404);
});

test("使用済み、取消済み、期限切れは取り消せず、行も変わらない", async () => {
  const ids = [];
  for (const change of ["used_at = 1", "revoked_at = 1", "expires_at = 1"]) {
    const { id } = await issued(alice);
    await env.DB.prepare(`UPDATE invitation SET ${change} WHERE id = ?`)
      .bind(id)
      .run();
    ids.push(id);
  }
  const before = await rows();
  for (const id of ids) expect((await revoke(alice, id)).status).toBe(404);
  expect(await rows()).toEqual(before);
});

test("全ページと登録中の枠を含めて残数を返す", async () => {
  const { id } = await issued(alice);
  for (let i = 0; i < 4; i++) await issued(alice);
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const now = Date.now();
    vi.setSystemTime(now);
    await env.DB.prepare("UPDATE invitation SET used_at=? WHERE id=?")
      .bind(now - 600000, id)
      .run();
    expect(await list(alice, "?limit=1")).toMatchObject({ available: 0 });
    vi.setSystemTime(now + 1);
    expect(await list(alice, "?limit=1")).toMatchObject({ available: 1 });
  } finally {
    vi.useRealTimers();
  }
});
