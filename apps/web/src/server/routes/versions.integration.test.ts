import { env } from "cloudflare:workers";
import type {
  OwnedVersion,
  OwnedWork,
  OwnedWorkDetail,
  Page,
} from "@vernis/shared";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createUser, login, send } from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";
import { addVersion } from "../services/versions";
import {
  clearWorks,
  codeOf,
  contentKeys,
  count,
  createWork,
  form,
  sharedPath,
  storedKeys,
  upload,
  WORKS,
} from "./test-works";

let cookie: string;
let ownerId: string;
beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  await clearWorks();
  ownerId = (await createUser("alice")).id;
  cookie = (await login("alice")).cookie;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});
const add = (id: string, as = cookie) =>
  upload(as, form("<p>新しい版</p>"), `${WORKS}/${id}/versions`);
const remove = (id: string, versionNo: number | string, as = cookie) =>
  send(`${WORKS}/${id}/versions/${versionNo}`, undefined, {
    cookie: as,
    method: "DELETE",
  });
const detail = async (id: string) =>
  (await send(`${WORKS}/${id}`, undefined, { cookie })).json<OwnedWorkDetail>();
const active = async (id: string) =>
  (await detail(id)).versions
    .filter(({ deleted }) => !deleted)
    .map(({ versionNo }) => versionNo);
/** 有効な版がn件ある作品を作る */
async function workWith(n: number) {
  const { id } = await createWork(cookie);
  await env.DB.batch([
    ...Array.from({ length: n - 1 }, (_, i) =>
      env.DB.prepare(
        "INSERT INTO work_version VALUES (?, ?, ?, ?, 3, 1, NULL)",
      ).bind(`${id}-${i + 2}`, id, i + 2, `${id}-${i + 2}`),
    ),
    env.DB.prepare("UPDATE work SET next_version_no = ? WHERE id = ?").bind(
      n + 1,
      id,
    ),
  ]);
  return id;
}
/** 有効な版と、保存されたHTMLが一致するか */
const consistent = async () => {
  const keys = await contentKeys("deleted_at IS NULL AND byte_size > 3");
  await vi.waitFor(async () => expect(await storedKeys()).toEqual(keys));
};

test("TC-08-B01 20個目は追加でき、21個目は上限で断る", async () => {
  const id = await workWith(19);
  const { shareUrl } = await detail(id);
  const response = await add(id);
  expect(response.status).toBe(201);
  expect(await response.json<OwnedVersion>()).toMatchObject({
    versionNo: 20,
    deleted: false,
  });
  const rejected = await add(id);
  expect(rejected.status).toBe(409);
  expect(await rejected.json()).toMatchObject({
    error: {
      code: "VERSION_LIMIT",
      message: expect.stringContaining("削除してから"),
    },
  });
  const work = await detail(id);
  expect(work.shareUrl).toBe(shareUrl);
  expect(work.latestVersionNo).toBe(20);
  await consistent();
  expect((await remove(id, 3)).status).toBe(204);
  expect(await (await add(id)).json()).toMatchObject({ versionNo: 21 });
});

test("TC-10-03 削除した版の番号を再利用しない", async () => {
  const { id } = await createWork(cookie);
  await add(id);
  await add(id);
  await env.DB.prepare(
    "INSERT INTO comment VALUES ('c', ?, 3, NULL, NULL, '名前', '本文', 1)",
  )
    .bind(id)
    .run();
  expect((await remove(id, 3)).status).toBe(204);
  expect((await detail(id)).latestVersionNo).toBe(2);
  expect(await count("comment")).toBe(1);
  expect((await remove(id, 3)).status).toBe(404);
  expect(await (await add(id)).json()).toMatchObject({ versionNo: 4 });
  expect(await active(id)).toEqual([1, 2, 4]);
  await consistent();
});

test("TC-10-E01 最後の版は削除できず、作品の削除を案内する", async () => {
  const { id } = await createWork(cookie);
  const response = await remove(id, 1);
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({
    error: {
      code: "LAST_VERSION",
      message: expect.stringContaining("Dropを削除"),
    },
  });
  for (const versionNo of [2, 0, "x", "1.5"])
    expect((await remove(id, versionNo)).status).toBe(404);
  expect(await active(id)).toEqual([1]);
  await consistent();
});

test("同時に追加・削除しても、上限と最後の1版を守る", async () => {
  for (const [n, expected] of [
    [18, [201, 201]],
    [19, [201, 409]],
  ] as const) {
    const id = await workWith(n);
    const responses = await Promise.all([add(id), add(id)]);
    expect(responses.map(({ status }) => status).sort()).toEqual(expected);
    const numbers = await active(id);
    expect(numbers).toHaveLength(20);
    expect(new Set(numbers).size).toBe(20);
  }
  await consistent();

  const { id } = await createWork(cookie);
  await add(id);
  await env.DB.batch(
    [1, 2].map((versionNo) =>
      env.DB.prepare(
        "INSERT INTO comment VALUES (?, ?, ?, NULL, NULL, '名前', '本文', 1)",
      ).bind(`c${versionNo}`, id, versionNo),
    ),
  );
  const responses = await Promise.all([remove(id, 1), remove(id, 2)]);
  expect(responses.map(({ status }) => status).sort()).toEqual([204, 409]);
  expect(await active(id)).toHaveLength(1);
  expect(await count("comment")).toBe(2);
  await consistent();
});

test("他人は版を操作できず、HTMLも保存されない", async () => {
  const { id } = await createWork(cookie);
  await add(id);
  await createUser("bob");
  const bob = (await login("bob")).cookie;
  for (const response of [
    await add(id, bob),
    await add("unknown"),
    await remove(id, 1, bob),
  ])
    expect(response.status).toBe(404);
  expect((await add(id, "")).status).toBe(401);
  const invalid = await upload(cookie, form("文章"), `${WORKS}/${id}/versions`);
  expect(await codeOf(invalid)).toBe("FILE_NOT_HTML");
  expect(await active(id)).toEqual([1, 2]);
  await consistent();
});

test("非公開の作品で版を操作しても、公開に戻らない", async () => {
  const { id } = await createWork(cookie);
  await env.DB.prepare("UPDATE work SET hidden_at = 1").run();
  expect((await add(id)).status).toBe(201);
  expect((await detail(id)).hidden).toBe(true);
  expect((await remove(id, 2)).status).toBe(204);
  expect((await detail(id)).hidden).toBe(true);
  expect(await active(id)).toEqual([1]);
});

test("一覧の配信URLは版の追加と最新版の削除に追従する", async () => {
  const work = await createWork(cookie);
  const latest = async () =>
    (await (await send(WORKS, undefined, { cookie })).json<Page<OwnedWork>>())
      .items[0];
  expect((await latest()).contentUrl).toBe(work.contentUrl);
  expect((await add(work.id)).status).toBe(201);
  const [key] = await contentKeys("version_no = 2");
  const contentUrl = `${env.CONTENT_ORIGIN}/v/${key}`;
  expect(await latest()).toMatchObject({ latestVersionNo: 2, contentUrl });
  expect((await detail(work.id)).contentUrl).toBe(contentUrl);
  expect((await remove(work.id, 2)).status).toBe(204);
  expect(await latest()).toMatchObject({
    latestVersionNo: 1,
    contentUrl: work.contentUrl,
  });
});

test.each(["R2", "D1"])(
  "TC-19-E01 %s障害で追加に失敗すると投稿者にもゲストにも元の版だけが見える",
  async (store) => {
    const work = await createWork(cookie);
    const shared = async () => {
      const response = await send(sharedPath(work));
      expect(response.status).toBe(200);
      return response.json();
    };
    const original = await shared();
    expect(original).toMatchObject({
      latestVersionNo: 1,
      versions: [{ versionNo: 1 }],
    });
    const keys = await storedKeys();
    const bucket =
      store === "R2"
        ? ({
            put: async () => {
              throw new Error("R2の障害");
            },
          } as unknown as R2Bucket)
        : env.WORKS_BUCKET;
    if (store === "D1")
      await env.DB.exec(
        "CREATE TRIGGER fail_version BEFORE INSERT ON work_version BEGIN SELECT RAISE(ABORT, 'D1の障害'); END",
      );
    try {
      await expect(
        addVersion(
          { DB: env.DB, WORKS_BUCKET: bucket },
          work.id,
          ownerId,
          new TextEncoder().encode("<p>新しい版</p>"),
        ),
      ).rejects.toThrow(`${store}の障害`);
    } finally {
      if (store === "D1") await env.DB.exec("DROP TRIGGER fail_version");
    }
    expect(await active(work.id)).toEqual([1]);
    expect((await detail(work.id)).latestVersionNo).toBe(1);
    expect(await shared()).toEqual(original);
    expect(await storedKeys()).toEqual(keys);
  },
);
