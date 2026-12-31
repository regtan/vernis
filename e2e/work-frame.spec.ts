import { expect, test } from "./fixtures/account";
import { expectNoHorizontalScroll } from "./fixtures/inspect";
import {
  openAsGuest,
  openFeedback,
  publish,
  react,
  reaction,
  versionHtml,
  workFrame,
} from "./fixtures/work";

test("TC-09-01 TC-09-02 最新の版を表示し、過去の版と切り替えられる", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1), versionHtml(2));
  const guest = await openAsGuest(newContext, work.url);
  const frame = workFrame(guest);
  await expect(frame.getByText("版の目印2。")).toBeVisible();
  await guest.getByRole("combobox", { name: "版" }).selectOption("1");
  await expect(frame.getByText("版の目印1。")).toBeVisible();
  await expect(guest.getByText("過去の版（v1）")).toBeVisible();
  await guest.getByRole("button", { name: "最新の版を見る" }).click();
  await expect(frame.getByText("版の目印2。")).toBeVisible();
});

test("TC-10-02 最新の版を削除すると、残る最新の版を表示する", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, ...[1, 2, 3].map((no) => versionHtml(no)));
  await work.deleteVersion(3);
  const guest = await openAsGuest(newContext, work.url);
  await expect(workFrame(guest).getByText("版の目印2。")).toBeVisible();
  await expect(guest.getByRole("combobox", { name: "版" })).toHaveText(
    "v2（最新）v1",
  );
});

test("TC-15-01 作品のスクリプトが動き、375pxでも横にはみ出さない", async ({
  page,
  newContext,
}) => {
  const work = await publish(
    page,
    versionHtml(1, `<button onclick="this.textContent='押した'">押す</button>`),
  );
  const guest = await openAsGuest(newContext, work.url);
  await guest.setViewportSize({ width: 375, height: 700 });
  await workFrame(guest).getByRole("button", { name: "押す" }).click();
  await expect(
    workFrame(guest).getByRole("button", { name: "押した" }),
  ).toBeVisible();
  await expectNoHorizontalScroll(guest);
  await openFeedback(guest);
  const top = async (name: string) =>
    (await guest.getByRole("heading", { name }).boundingBox())?.y ?? 0;
  const frameBox = await guest.locator("iframe").boundingBox();
  expect(await top("コメント")).toBeGreaterThan(
    (frameBox?.y ?? 0) + (frameBox?.height ?? 0),
  );
});

for (const [width, height, ratio] of [
  [1280, 800, 0.65],
  [375, 700, 0.6],
] as const) {
  test(`幅${width}pxでDropを全幅に表示し、下書きを保って開閉する`, async ({
    page,
    newContext,
  }) => {
    const work = await publish(page, versionHtml(1));
    const guest = await openAsGuest(newContext, work.url);
    await guest.setViewportSize({ width, height });
    const toggle = guest.locator('button[aria-controls="feedback-panel"]');
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveAccessibleName(
      width === 375 ? "コメント 0件、リアクション 0件" : "コメント 0件",
    );
    const frame = guest.locator("iframe");
    const closed = await frame.evaluate((e) =>
      e.getBoundingClientRect().toJSON(),
    );
    expect(closed.x).toBe(0);
    expect(closed.width).toBe(width);
    expect(closed.height).toBeGreaterThanOrEqual(height * ratio);
    if (width === 375) await expect(reaction(guest, "いいね", 0)).toBeHidden();
    else await expect(reaction(guest, "いいね", 0)).toBeVisible();
    await openFeedback(guest);
    const opened = await frame.evaluate((e) =>
      e.getBoundingClientRect().toJSON(),
    );
    expect(opened.height).toBeLessThan(closed.height);
    expect(opened.bottom).toBeLessThanOrEqual(
      await guest
        .locator("[data-feedback-bar]")
        .evaluate((e) => e.getBoundingClientRect().top),
    );
    expect(
      await guest.evaluate(() => document.documentElement.scrollHeight),
    ).toBe(height);
    await react(guest, "いいね", 0);
    const draft = guest.getByLabel("コメントの本文");
    await draft.fill("途中");
    await toggle.click();
    await expect(draft).toBeHidden();
    if (width === 375) {
      await expect(toggle).toHaveAccessibleName(
        "コメント 0件、リアクション 1件",
      );
      await expect(reaction(guest, "いいね", 1)).toBeHidden();
    }
    await openFeedback(guest);
    await expect(draft).toHaveValue("途中");
  });
}
