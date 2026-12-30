import { expect, test } from "vitest";
import { reactionsQuery, writeFeed } from "./feedback";
import { createQueryClient } from "./queries";

test("別作品の書き込みも同じオリジンのロックが空くまで待つ", async () => {
  const client = createQueryClient();
  let started = false;
  let result: Promise<number> | undefined;
  await navigator.locks.request("vernis-feedback", async () => {
    result = writeFeed(client, "another", async () => {
      started = true;
      return 1;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(started).toBe(false);
  });
  expect(await result).toBe(1);
});

test("書き込み前に始まった初回取得は古い結果を返すので中断する", async () => {
  const client = createQueryClient();
  const query = reactionsQuery("s1");
  let aborted = false;
  const loading = client
    .fetchQuery({
      ...query,
      queryFn: ({ signal }) =>
        new Promise<never>((_, reject) => {
          signal.addEventListener("abort", () => {
            aborted = true;
            reject(signal.reason);
          });
        }),
    })
    .catch(() => {});
  await writeFeed(client, "s1", async () => expect(aborted).toBe(true));
  await loading;
});
