import { expect, newAccount, test } from "./fixtures/account";
import { expectNoHorizontalScroll } from "./fixtures/inspect";
import {
  openAsGuest,
  openFeedback,
  publish,
  publishAs,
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
  await guest.getByRole("combobox", { name: "rev" }).selectOption("1");
  await expect(frame.getByText("版の目印1。")).toBeVisible();
  await expect(guest.getByText("過去のrev1")).toBeVisible();
  await guest.getByRole("button", { name: "最新のrevを見る" }).click();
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
  await expect(guest.getByRole("combobox", { name: "rev" })).toHaveText(
    "rev2（最新）rev1",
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
  [1280, 800, 0.85],
  [375, 700, 0.85],
  [320, 700, 0.7],
] as const) {
  test(`幅${width}pxでDropを全幅に表示し、下書きを保って開閉する`, async ({
    page,
    newContext,
  }) => {
    const work = await publish(
      page,
      versionHtml(1, '<input aria-label="作品内の入力">'),
    );
    const guest = await openAsGuest(newContext, work.url);
    await guest.setViewportSize({ width, height });
    const toggle = guest.locator('button[aria-controls="feedback-panel"]');
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveAccessibleName(
      "コメントとリアクションを開く（コメント 0件、リアクション 0件）",
    );
    const input = workFrame(guest).getByLabel("作品内の入力");
    await input.fill("作品の状態");
    const frame = guest.locator("iframe");
    const closed = await frame.evaluate((e) =>
      e.getBoundingClientRect().toJSON(),
    );
    expect(closed.x).toBe(0);
    expect(closed.width).toBe(width);
    expect(closed.height).toBeGreaterThanOrEqual(height * ratio);
    expect(closed.bottom).toBe(height);
    await expectNoHorizontalScroll(guest);
    await expect(reaction(guest, "いいね", 0)).toBeHidden();
    await openFeedback(guest);
    const close = guest.getByRole("button", {
      name: "コメントとリアクションを閉じる",
    });
    await expect(close).toBeFocused();
    await expect(toggle).toBeHidden();
    await expectNoHorizontalScroll(guest);
    const right = await close.evaluate((e) => e.getBoundingClientRect().left);
    const buttons = guest
      .getByRole("region", { name: "リアクション" })
      .getByRole("button");
    await expect(buttons).toHaveCount(6);
    for (const button of await buttons.all()) {
      await expect(button).toBeInViewport();
      expect(
        await button.evaluate((e) => e.getBoundingClientRect().right),
      ).toBeLessThanOrEqual(right);
    }
    const opened = await frame.evaluate((e) =>
      e.getBoundingClientRect().toJSON(),
    );
    expect(opened.height).toBeLessThan(closed.height);
    expect(opened.bottom).toBeLessThanOrEqual(
      await guest
        .locator("#feedback-panel")
        .evaluate((e) => e.getBoundingClientRect().top),
    );
    expect(
      await guest.evaluate(() => document.documentElement.scrollHeight),
    ).toBe(height);
    await react(guest, "いいね", 0);
    const draft = guest.getByLabel("コメントの本文");
    await draft.fill("途中");
    await close.click();
    await expect(toggle).toBeFocused();
    await expect(draft).toBeHidden();
    await expect(toggle).toHaveAccessibleName(
      "コメントとリアクションを開く（コメント 0件、リアクション 1件）",
    );
    await expect(reaction(guest, "いいね", 1)).toBeHidden();
    await openFeedback(guest);
    await expect(input).toHaveValue("作品の状態");
    await expect(draft).toHaveValue("途中");
  });
}

test("長いタイトルと投稿者名でもヘッダーは1段で、パネルで全文を読める", async ({
  page,
  newContext,
}) => {
  const title = "空".repeat(100);
  const displayName = "花".repeat(30);
  const work = await publishAs(
    page,
    { ...newAccount(), displayName },
    versionHtml(1).replace("朝の空", title),
    versionHtml(2),
  );
  await page.goto(work.url);
  const guest = await openAsGuest(newContext, work.url);
  for (const viewer of [page, guest]) {
    for (const width of [320, 1280]) {
      await viewer.setViewportSize({ width, height: 800 });
      const header = viewer.getByRole("banner");
      await expect(
        header.getByRole(viewer === page ? "button" : "link", {
          name: viewer === page ? "メニュー" : "ログイン",
        }),
      ).toBeVisible();
      await expect(
        header.getByRole("heading", { level: 1, name: title }),
      ).toHaveAttribute("title", title);
      await expect(header.locator("p[title]")).toHaveAttribute(
        "title",
        displayName,
      );
      for (const line of [header.locator("h1"), header.locator("p[title]")]) {
        await expect(line).toBeVisible();
        await expect(line).toHaveCSS("text-overflow", "ellipsis");
        await expect(line).toHaveCSS("white-space", "nowrap");
        expect(await line.evaluate((e) => e.clientWidth)).toBeGreaterThan(24);
      }
      const picker = header.getByRole("combobox", { name: "rev", exact: true });
      await expect(picker).toHaveValue("2");
      expect(
        await picker.evaluate((e) => e.getBoundingClientRect().height),
      ).toBeGreaterThanOrEqual(44);
      expect(
        await header.evaluate((e) => e.getBoundingClientRect().height),
      ).toBeLessThanOrEqual(55);
      await expectNoHorizontalScroll(viewer);
      await openFeedback(viewer);
      const full = viewer
        .locator("#feedback-panel")
        .getByText(`${title}（投稿者 ${displayName}）`, { exact: true });
      await expect(full).toBeVisible();
      expect(
        await full.evaluate(
          (e) =>
            e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight,
        ),
      ).toBe(true);
      await expectNoHorizontalScroll(viewer);
      await viewer
        .getByRole("button", { name: "コメントとリアクションを閉じる" })
        .click();
    }
  }
});
