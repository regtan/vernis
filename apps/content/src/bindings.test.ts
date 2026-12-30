import { env, exports } from "cloudflare:workers";
import { expect, test } from "vitest";
import content from "./index";

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import("../../web/src/server/index");
    }
    interface Env {
      WORKS_BUCKET: R2Bucket;
      DB: D1Database;
      CONTENT: Fetcher;
    }
  }
}

test("TC-15-03 配信が本体のD1照会結果を使ってR2から読み取る", async () => {
  const id = crypto.randomUUID();
  const url = `http://localhost/__smoke/${id}`;
  const web = await exports.default.fetch(url);
  expect(await web.text()).toBe(`本体 ${id}`);
  const row = await env.DB.prepare("SELECT objectKey FROM smoke WHERE id=?")
    .bind(id)
    .first<{ objectKey: string }>();
  expect(row?.objectKey).toMatch(/^smoke\//);
  const response = await env.CONTENT.fetch(url);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe(`配信 ${id}`);
  await expect(exports.default.fetch(url)).rejects.toThrow(
    "UNIQUE constraint failed",
  );
  const objects = await env.WORKS_BUCKET.list({ prefix: "smoke/" });
  expect(objects.objects.map((object) => object.key)).toEqual([row?.objectKey]);
});

test("配信の疎通用経路はテスト時だけ有効になる", async () => {
  const id = crypto.randomUUID();
  const url = `http://localhost/__smoke/${id}`;
  await exports.default.fetch(url);
  const bindings = {
    WORKS_BUCKET: env.WORKS_BUCKET,
    CONTENT_RESOLVER: exports.ContentResolver,
    SMOKE: "1",
  };
  const response = await content.fetch(new Request(url), bindings);
  expect(await response.text()).toBe(`配信 ${id}`);
  expect(
    (await content.fetch(new Request(url), { ...bindings, SMOKE: undefined }))
      .status,
  ).toBe(404);
  expect((await exports.default.fetch("http://localhost/")).status).toBe(404);
});
