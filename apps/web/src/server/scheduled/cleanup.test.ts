import { afterEach, expect, test, vi } from "vitest";
import { cleanUpFiles, runDailyJob } from "./cleanup";

afterEach(() => {
  vi.restoreAllMocks();
});
const DAY = 24 * 60 * 60 * 1000;
const NOW = 10 * DAY;
type File = [key: string, uploaded: number];

/** usedだけが有効な版から参照されている */
function setup(files: File[], used: string[]) {
  const env = {
    DB: {
      prepare: () => ({
        bind: (json: string) => ({
          all: async () => ({
            results: (JSON.parse(json) as string[])
              .filter((key) => used.includes(key))
              .map((content_key) => ({ content_key })),
          }),
          run: async () => ({ meta: { changes: 0 } }),
        }),
      }),
    },
    WORKS_BUCKET: {
      list: vi.fn(async () => ({
        objects: files.map(([key, time]) => ({
          key,
          uploaded: new Date(time),
        })),
        truncated: false,
      })),
      delete: vi.fn(async () => {}),
    },
  };
  return { env, bindings: env as never };
}

test("ちょうど24時間たった未参照のファイルだけを消す", async () => {
  const { env, bindings } = setup(
    [
      ["1ミリ秒前", NOW - DAY + 1],
      ["ちょうど", NOW - DAY],
      ["非公開の作品の有効な版", 0],
    ],
    ["非公開の作品の有効な版"],
  );
  expect(await cleanUpFiles(bindings, NOW)).toEqual({
    deleted: 1,
    skipped: 0,
    complete: true,
  });
  expect(env.WORKS_BUCKET.delete.mock.calls).toEqual([[["ちょうど"]]]);
});

test("使われているか確かめられなければ、消さない", async () => {
  const { env, bindings } = setup([["不明", 0]], []);
  env.DB.prepare = () => {
    throw new Error("障害");
  };
  expect(await cleanUpFiles(bindings, NOW)).toMatchObject({
    deleted: 0,
    skipped: 1,
  });
  expect(env.WORKS_BUCKET.delete).not.toHaveBeenCalled();
});

test("一覧の取得は同じ位置で再試行し、続けられなければ未完了を記録する", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const once = setup([["古い", 0]], []);
  once.env.WORKS_BUCKET.list.mockRejectedValueOnce(new Error("一時的"));
  expect(await cleanUpFiles(once.bindings, NOW)).toMatchObject({
    deleted: 1,
    complete: true,
  });
  const { env, bindings } = setup([], []);
  env.WORKS_BUCKET.list.mockRejectedValue(new Error("秘密のキー"));
  await runDailyJob(bindings, NOW);
  expect(env.WORKS_BUCKET.list).toHaveBeenCalledTimes(3);
  expect(log.mock.calls).toEqual([
    [
      {
        daily: "incomplete",
        failed: ["files"],
        files: { deleted: 0, skipped: 0, complete: false },
        rows: { expiredLogins: 0, expiredLinks: 0, oldLimits: 0 },
      },
    ],
  ]);
});

test("削除に失敗した表はrowsとfailedに同じ名前で記録する", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { env, bindings } = setup([], []);
  env.DB.prepare = () => {
    throw new Error("障害");
  };
  await runDailyJob(bindings, NOW);
  expect(log).toHaveBeenCalledWith({
    daily: "incomplete",
    failed: ["expiredLogins", "expiredLinks", "oldLimits"],
    files: { deleted: 0, skipped: 0, complete: true },
    rows: { expiredLogins: null, expiredLinks: null, oldLimits: null },
  });
});
