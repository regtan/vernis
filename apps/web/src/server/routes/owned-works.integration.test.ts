import { env, exports } from "cloudflare:workers";
import type { OwnedWork, OwnedWorkDetail, Page } from "@vernis/shared";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createUser, login, origin, send } from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";
import { createWork, WORKS } from "./test-works";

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
const get = <T>(cookie: string, path = "") =>
  send(WORKS + path, undefined, { cookie }).then((response) =>
    response.json<T>(),
  );
const rename = (cookie: string, id: string, title: unknown) =>
  send(`${WORKS}/${id}`, { title }, { cookie, method: "PATCH" });

test("TC-07-01 本人の作品だけを新しい順に返す", async () => {
  const first = await createWork(alice, "1つ目");
  await env.DB.prepare("UPDATE work SET created_at = created_at - 1000").run();
  const second = await createWork(alice, "2つ目");
  const other = await createWork(bob, "他人");
  const { items, nextCursor } = await get<Page<OwnedWork>>(alice);
  expect(items.map(({ id }) => id)).toEqual([second.id, first.id]);
  expect(items.map((w) => w.contentUrl)).toEqual([
    second.contentUrl,
    first.contentUrl,
  ]);
  expect(nextCursor).toBeNull();
  expect((await get<Page<OwnedWork>>(bob)).items.map(({ id }) => id)).toEqual([
    other.id,
  ]);
  expect((await send(WORKS)).status).toBe(401);
});

test("同時刻の作品も重複なく巡回し、件数を別々に数える", async () => {
  const works = [await createWork(alice, "A"), await createWork(alice, "B")];
  await env.DB.batch([
    env.DB.prepare("UPDATE work SET created_at = 1"),
    ...["c1", "c2"].map((id) =>
      env.DB.prepare(
        "INSERT INTO comment (id, work_id, version_no, author_name, body, created_at) VALUES (?, ?, 1, '名前', '本文', 1)",
      ).bind(id, works[0].id),
    ),
    ...["like", "love", "fire"].map((emoji) =>
      env.DB.prepare("INSERT INTO reaction VALUES (?, 'actor', ?, 1)").bind(
        works[0].id,
        emoji,
      ),
    ),
    // 削除した版のコメントも数える
    env.DB.prepare(
      "INSERT INTO work_version VALUES ('v2', ?, 2, 'key', 1, 1, 1)",
    ).bind(works[0].id),
  ]);
  const seen: OwnedWork[] = [];
  let cursor: string | null = "";
  while (cursor !== null) {
    const page: Page<OwnedWork> = await get(
      alice,
      `?limit=1${cursor && `&cursor=${encodeURIComponent(cursor)}`}`,
    );
    seen.push(...page.items);
    cursor = page.nextCursor;
  }
  expect(seen.map(({ id }) => id).sort()).toEqual(
    works.map(({ id }) => id).sort(),
  );
  expect(seen.find(({ id }) => id === works[0].id)).toMatchObject({
    commentCount: 2,
    reactionCount: 3,
    latestVersionNo: 1,
  });
  expect(seen.find(({ id }) => id === works[1].id)).toMatchObject({
    commentCount: 0,
    reactionCount: 0,
  });
  const detail = await get<OwnedWorkDetail>(alice, `/${works[0].id}`);
  expect(
    detail.versions.map(({ versionNo, deleted }) => [versionNo, deleted]),
  ).toEqual([
    [1, false],
    [2, true],
  ]);
  for (const query of ["?limit=101", "?cursor=broken"])
    expect(
      (await send(WORKS + query, undefined, { cookie: alice })).status,
    ).toBe(400);
});

test("他人の作品は、取得も変更も404になり変わらない", async () => {
  const work = await createWork(alice, "元の題名");
  for (const id of [work.id, "unknown"]) {
    const response = await send(`${WORKS}/${id}`, undefined, { cookie: bob });
    expect(response.status).toBe(404);
    expect((await rename(bob, id, "奪取")).status).toBe(404);
  }
  const foreign = await exports.default.fetch(`${origin}${WORKS}/${work.id}`, {
    method: "PATCH",
    headers: {
      Origin: "https://evil.example.com",
      Cookie: alice,
      "Content-Type": "application/json",
    },
    body: '{"title":"奪取"}',
  });
  expect(foreign.status).toBe(403);
  expect((await rename(alice, work.id, "　")).status).toBe(400);
  expect(await get(alice, `/${work.id}`)).toEqual(work);
});

test("非公開の作品も所有者は管理できるが、公開には戻せない", async () => {
  const work = await createWork(alice);
  await env.DB.prepare("UPDATE work SET hidden_at = 1").run();
  const response = await send(
    `${WORKS}/${work.id}`,
    { title: "　新しい題名 ", hidden: false, hiddenAt: null },
    { cookie: alice, method: "PATCH" },
  );
  expect(response.status).toBe(200);
  const expected = {
    id: work.id,
    title: "新しい題名",
    hidden: true,
    contentUrl: null,
  };
  expect(await response.json()).toMatchObject(expected);
  expect((await get<Page<OwnedWork>>(alice)).items).toMatchObject([expected]);
  expect(await get(alice, `/${work.id}`)).toMatchObject(expected);
  expect(
    await env.DB.prepare("SELECT hidden_at FROM work").first("hidden_at"),
  ).toBe(1);
});
