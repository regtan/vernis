import { expect, test, vi } from "vitest";
import { Conflict } from "../errors";
import { deleteVersion } from "../services/versions";

test("更新0件なら、対象の有無で結果を分け、HTMLは消さない", async () => {
  const waitUntil = vi.fn();
  const run = (remaining: unknown[]) =>
    deleteVersion(
      {
        DB: {
          prepare: () => ({ bind: () => ({}) }),
          batch: async () => [{ results: [] }, {}, { results: remaining }],
        },
      } as never,
      { waitUntil },
      "work",
      "owner",
      1,
    );
  expect(await run([])).toBe(false);
  const last = await run([{ content_key: "a" }]).catch((error) => error);
  expect(last).toBeInstanceOf(Conflict);
  expect(last.code).toBe("LAST_VERSION");
  expect(waitUntil).not.toHaveBeenCalled();
});
