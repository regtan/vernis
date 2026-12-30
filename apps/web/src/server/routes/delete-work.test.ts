import { expect, test, vi } from "vitest";
import { deleteWork } from "../services/delete-work";

test("D1で作品を消せたときだけ、全版のHTMLを消す", async () => {
  const run = async (batch: () => Promise<unknown>) => {
    const remove = vi.fn(async () => {});
    const waitUntil = vi.fn();
    const DB = { prepare: () => ({ bind: () => ({}) }), batch };
    const result = await deleteWork(
      { DB, WORKS_BUCKET: { delete: remove } } as never,
      { waitUntil },
      "work",
      "owner",
    ).catch(() => "失敗");
    return { result, removed: remove.mock.calls };
  };
  const versions = {
    results: [{ content_key: "a" }, { content_key: "b" }],
  };
  expect(await run(() => Promise.reject(new Error()))).toEqual({
    result: "失敗",
    removed: [],
  });
  expect(await run(async () => [{ results: [] }, { results: [] }])).toEqual({
    result: false,
    removed: [],
  });
  expect(
    await run(async () => [versions, { results: [{ id: "work" }] }]),
  ).toEqual({ result: true, removed: [[["a", "b"]]] });
});
