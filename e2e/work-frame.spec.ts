import { expect, test } from "./fixtures/account";
import { openAsGuest, publish, versionHtml, workFrame } from "./fixtures/work";

test("TC-09-01 TC-09-02 最新の版を表示し、過去の版と切り替えられる", async ({
  page,
  browser,
}) => {
  const work = await publish(page, versionHtml(1), versionHtml(2));
  const guest = await openAsGuest(browser, work.url);
  const frame = workFrame(guest);
  await expect(frame.getByText("版の目印2。")).toBeVisible();
  await guest.getByRole("combobox", { name: "版" }).selectOption("1");
  await expect(frame.getByText("版の目印1。")).toBeVisible();
  await expect(guest.getByText("過去の版（v1）")).toBeVisible();
  await guest.getByRole("button", { name: "最新の版を見る" }).click();
  await expect(frame.getByText("版の目印2。")).toBeVisible();
  await guest.context().close();
});

test("TC-10-02 最新の版を削除すると、残る最新の版を表示する", async ({
  page,
  browser,
}) => {
  const work = await publish(page, ...[1, 2, 3].map((no) => versionHtml(no)));
  await work.deleteVersion(3);
  const guest = await openAsGuest(browser, work.url);
  await expect(workFrame(guest).getByText("版の目印2。")).toBeVisible();
  await expect(guest.getByRole("combobox", { name: "版" })).toHaveText(
    "v2（最新）v1",
  );
  await guest.context().close();
});

test("TC-15-01 作品のスクリプトが動き、375pxでも横にはみ出さない", async ({
  page,
  browser,
}) => {
  const work = await publish(
    page,
    versionHtml(1, `<button onclick="this.textContent='押した'">押す</button>`),
  );
  const guest = await openAsGuest(browser, work.url);
  await guest.setViewportSize({ width: 375, height: 700 });
  await workFrame(guest).getByRole("button", { name: "押す" }).click();
  await expect(
    workFrame(guest).getByRole("button", { name: "押した" }),
  ).toBeVisible();
  expect(
    await guest.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const top = async (name: string) =>
    (await guest.getByRole("heading", { name }).boundingBox())?.y ?? 0;
  const frameBox = await guest.locator("iframe").boundingBox();
  expect(await top("コメント")).toBeGreaterThan(
    (frameBox?.y ?? 0) + (frameBox?.height ?? 0),
  );
  await guest.context().close();
});
