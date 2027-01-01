import { expect, test } from "@playwright/test";
import { openFeedback } from "../fixtures/work";
import {
  appOrigin,
  contentOrigin,
  fixture,
  inventory,
  shareId,
} from "./fixtures";
import { median } from "./stats";

test("4Gでコメント本文に入力できるまで", async ({ browser }) => {
  const url = `${appOrigin}/w/${shareId(fixture(inventory(), "1MB"))}`;
  const times: (number | null)[] = [];
  for (let i = 0; i < 5; i++) {
    const context = await browser.newContext({ serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      await page.route("**/*", (route) =>
        [appOrigin, contentOrigin].includes(
          new URL(route.request().url()).origin,
        )
          ? route.continue()
          : route.abort(),
      );
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 150,
        downloadThroughput: 1600000 / 8,
        uploadThroughput: 750000 / 8,
        connectionType: "cellular4g",
      });
      const elapsed = await Promise.race([
        (async () => {
          const r = await page.goto(url, { waitUntil: "commit" });
          if (!r?.ok()) throw new Error();
          await openFeedback(page);
          const field = page.getByLabel("コメントの本文");
          await field.fill("あ");
          return field.evaluate((el) =>
            (el as HTMLTextAreaElement).value === "あ"
              ? performance.now()
              : null,
          );
        })(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 15000)),
      ]);
      times.push(elapsed);
    } catch {
      times.push(null);
    } finally {
      await context.close();
    }
  }
  const sorted = times.filter((t) => t !== null).sort((a, b) => a - b);
  console.log({
    timesMs: times,
    medianMs: sorted.length === 5 ? median(sorted) : null,
  });
  expect(sorted).toHaveLength(5);
  expect(sorted[4]).toBeLessThanOrEqual(3000);
});
