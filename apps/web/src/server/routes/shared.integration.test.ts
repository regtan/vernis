import { env } from "cloudflare:workers";
import { type SharedWork, sharedWorkSchema } from "@vernis/shared";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createUser, login, send } from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";
import {
  codeOf,
  contentKeys,
  createWork,
  form,
  sharedPath,
  upload,
  WORKS,
} from "./test-works";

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
const addVersion = (id: string) =>
  upload(alice, form("<p>次の版</p>"), `${WORKS}/${id}/versions`);

test("欠番があっても、有効な版と最新の番号だけを返す", async () => {
  const work = await createWork(alice, "星空");
  for (let i = 0; i < 3; i++) await addVersion(work.id);
  for (const versionNo of [2, 4])
    await send(`${WORKS}/${work.id}/versions/${versionNo}`, undefined, {
      cookie: alice,
      method: "DELETE",
    });
  const response = await send(sharedPath(work));
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  const shared = await response.json<SharedWork>();
  expect(shared).toMatchObject({
    title: "星空",
    ownerName: "aliceの名前",
    isOwner: false,
    latestVersionNo: 3,
  });
  expect(shared.versions.map(({ versionNo }) => versionNo)).toEqual([1, 3]);
  const urls = shared.versions.map(({ contentUrl }) => contentUrl).sort();
  expect(urls).toEqual(
    (await contentKeys("deleted_at IS NULL")).map(
      (key) => `${env.CONTENT_ORIGIN}/v/${key}`,
    ),
  );
});

test("公開をやめた作品は、所有者にも404を返し配信URLを含めない", async () => {
  const work = await createWork(alice);
  const deleted = await createWork(alice);
  await env.DB.prepare("UPDATE work SET hidden_at = 1 WHERE id = ?")
    .bind(work.id)
    .run();
  await send(`${WORKS}/${deleted.id}`, undefined, {
    cookie: alice,
    method: "DELETE",
  });
  for (const path of [
    sharedPath(work),
    sharedPath(deleted),
    "/api/v1/shared/unknown",
  ])
    for (const cookie of ["", alice]) {
      const response = await send(path, undefined, { cookie });
      expect(response.status).toBe(404);
      expect(await codeOf(response)).toBe("NOT_FOUND");
    }
});

test("TC-17-02 メールアドレスや内部のIDを返さない", async () => {
  const work = await createWork(alice);
  await addVersion(work.id);
  const { results } = await env.DB.prepare(
    "SELECT id FROM user UNION SELECT id FROM work UNION SELECT id FROM work_version",
  ).all<{ id: string }>();
  expect(results).toHaveLength(5);
  for (const [cookie, isOwner] of [
    ["", false],
    [bob, false],
    [alice, true],
  ] as const) {
    const response = await send(sharedPath(work), undefined, { cookie });
    const text = await response.text();
    expect(text).not.toContain("@");
    for (const { id } of results) expect(text).not.toContain(id);
    // 決めた項目以外が増えていないことも確かめる
    const body = JSON.parse(text);
    expect(sharedWorkSchema.parse(body)).toEqual(body);
    expect(body.isOwner).toBe(isOwner);
  }
});
