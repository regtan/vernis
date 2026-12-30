import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import local from "../apps/web/local.json" with { type: "json" };

test("TC-15-03 本体が保存したデータを作品配信から読み取れる", async ({
  page,
}) => {
  const id = randomUUID();
  for (const [origin, label] of [
    [local.vars.APP_ORIGIN, "本体"],
    [local.vars.CONTENT_ORIGIN, "配信"],
  ]) {
    const response = await page.goto(`${origin}/__smoke/${id}`);
    expect(response?.status()).toBe(200);
    await expect(page.locator("body")).toHaveText(`${label} ${id}`);
  }
});
