import { expect, test } from "./fixtures/account";
import { analyze, expectNoHorizontalScroll } from "./fixtures/inspect";
import { openMenu } from "./fixtures/menu";
import {
  comments,
  openAsGuest,
  openFeedback,
  postComment,
  publish,
  react,
  reaction,
  versionHtml,
  workFrame,
} from "./fixtures/work";

test("TC-08-01 TC-08-02 TC-11-01 TC-11-E01 投稿者とゲスト2人で、公開から削除まで通す", async ({
  page: owner,
  newContext,
}) => {
  const work = await publish(owner, versionHtml(1));
  const [a, b] = [
    await openAsGuest(newContext, work.url),
    await openAsGuest(newContext, work.url),
  ];
  const contentUrls: string[] = [];
  const keepUrl = async () =>
    contentUrls.push(
      (await a.locator("iframe").getAttribute("src")) ?? "見つからない",
    );
  await test.step("ゲストAのコメントとBのリアクションが、互いに見える", async () => {
    await postComment(a, "Aの感想", "ゲストA");
    await react(b, "いいね", 0);
    await keepUrl();
    await a.reload();
    await b.reload();
    await openFeedback(a);
    await openFeedback(b);
    await expect(workFrame(b).getByText("版の目印1。")).toBeVisible();
    await expect(comments(b)).toContainText("Aの感想");
    await expect(reaction(a, "いいね", 1)).toBeVisible();
  });

  await test.step("v2を追加しても、同じURLで反応が残る", async () => {
    await work.addVersion(versionHtml(2));
    await a.goto(work.url);
    await expect(workFrame(a).getByText("版の目印2。")).toBeVisible();
    await keepUrl();
    await openFeedback(a);
    await expect(comments(a)).toContainText("rev1、");
    await expect(reaction(a, "いいね", 1)).toBeVisible();
    await a.getByRole("combobox", { name: "rev" }).selectOption("1");
    await expect(workFrame(a).getByText("版の目印1。")).toBeVisible();
    await a.getByRole("button", { name: "最新のrevを見る" }).click();
    await expect(workFrame(a).getByText("版の目印2。")).toBeVisible();
  });

  await test.step("TC-07-02 変更したタイトルが、一覧と作品ページに出る", async () => {
    await owner.goto(`/works/${work.id}`);
    await owner.getByLabel("Dropのタイトル").fill("夜の空");
    await owner.getByRole("button", { name: "保存する" }).click();
    await expect(owner.getByText("タイトルを保存しました。")).toBeVisible();
    await owner.goto("/works");
    await expect(owner.getByRole("link", { name: "夜の空" })).toBeVisible();
    for (const guest of [a, b]) {
      await guest.reload();
      await expect(
        guest.getByRole("heading", { level: 1, name: "夜の空" }),
      ).toBeVisible();
    }
  });

  await test.step("投稿者がAのコメントを削除すると、Bからも消える", async () => {
    await owner.goto(work.url);
    await openFeedback(owner);
    await comments(owner)
      .getByRole("button", { name: /削除する/ })
      .click();
    await owner
      .getByRole("dialog")
      .getByRole("button", { name: "削除する" })
      .click();
    await expect(owner.getByText("コメントを削除しました")).toBeVisible();
    for (const guest of [a, b]) {
      await guest.reload();
      await openFeedback(guest);
      await expect(guest.getByText("コメントはまだありません。")).toBeVisible();
    }
  });

  await test.step("作品を削除すると、共有URLも配信URLも開けない", async () => {
    await work.remove();
    await a.goto(work.url);
    await expect(
      a.getByRole("heading", { name: "Dropを表示できません" }),
    ).toBeVisible();
    await expect(a.locator("iframe")).toHaveCount(0);
    expect(new Set(contentUrls).size).toBe(2);
    for (const url of contentUrls) {
      const response = await b.goto(url);
      expect(response?.status()).toBe(404);
      await expect(b.getByText("版の目印")).toHaveCount(0);
    }
  });
});

test("大文字の共有パスでは公開済みの作品も表示しない", async ({ page }) => {
  const work = await publish(page, versionHtml(1));
  await page.goto(work.url.replace("/w/", "/W/"));
  await expect(
    page.getByRole("heading", { name: "ページが見つかりません" }),
  ).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("同じゲストが2タブから同時に初投稿しても両方を削除できる", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1));
  const first = await openAsGuest(newContext, work.url);
  const second = await first.context().newPage();
  await second.goto(work.url);
  await Promise.all([
    postComment(first, "最初のタブ", "ゲストA"),
    postComment(second, "次のタブ", "ゲストA"),
  ]);
  await first.reload();
  await openFeedback(first);
  await expect(comments(first)).toHaveCount(2);
  for (const body of ["最初のタブ", "次のタブ"]) {
    const row = comments(first).filter({ hasText: body });
    await row.getByRole("button", { name: /削除する/ }).click();
    await first
      .getByRole("dialog")
      .getByRole("button", { name: "削除する" })
      .click();
    await expect(row).toHaveCount(0);
  }
  await first.reload();
  await openFeedback(first);
  await expect(first.getByText("コメントはまだありません。")).toBeVisible();
});

test("共有ページでDropの中を押すとメニューが閉じる", async ({ page }) => {
  const work = await publish(page, versionHtml(1, "<button>作品内</button>"));
  await page.goto(work.url);
  const inside = workFrame(page).getByRole("button", { name: "作品内" });
  await expect(inside).toBeVisible();
  await openMenu(page);
  await inside.click();
  await expect(page.getByRole("button", { name: "メニュー" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});

test("TC-11-04 閲覧ページから共有URLをコピーする", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1));
  const guest = await openAsGuest(newContext, `${work.url}?source=test#top`);
  await guest.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const share = guest.getByRole("button", { name: "URLをコピーして共有する" });
  const toggle = guest.locator('button[aria-controls="feedback-panel"]');
  for (const width of [375, 320]) {
    await guest.setViewportSize({ width, height: 700 });
    await expect(share).toBeVisible();
    const a = await share.boundingBox();
    const b = await toggle.boundingBox();
    if (!a || !b) throw new Error("ボタンが表示されていません");
    expect(a).toMatchObject({ x: b.x, y: b.y - 68, width: 56, height: 56 });
    await expectNoHorizontalScroll(guest);
    await share.click();
    await expect(guest.getByText("URLをコピーしました")).toBeVisible();
    expect(await guest.evaluate(() => navigator.clipboard.readText())).toBe(
      work.url,
    );
    await expectNoHorizontalScroll(guest);
    expect((await analyze(guest)).violations).toEqual([]);
  }
  await openFeedback(guest);
  await expect(share).toBeHidden();
  await expect(guest.getByText("URLをコピーしました")).toBeHidden();
});

test("TC-11-04 ログイン中も正規URLをコピーし、共有アイコンがチェックに変わる", async ({
  page,
}) => {
  const work = await publish(page, versionHtml(1));
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${work.url}?source=test#top`);
  await expect(
    page.getByRole("button", { name: "URLをコピーして共有する" }),
  ).toBeVisible();
  await openFeedback(page);
  await expect(page.getByLabel("コメントの本文")).toHaveAccessibleDescription(
    /として、rev1/,
  );
  await expect(page.getByLabel("名前", { exact: true })).toHaveCount(0);
  await page
    .getByRole("button", { name: "コメントとリアクションを閉じる" })
    .click();
  const share = page.getByRole("button", { name: "URLをコピーして共有する" });
  const check = share.locator('svg path[d="m4 12 5 5L20 6"]');
  await expect(share.locator("circle")).toHaveCount(3);
  await share.click();
  await expect(check).toBeVisible();
  await expect(page.getByText("URLをコピーしました")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    work.url,
  );
  await expect(share.locator("circle")).toHaveCount(3);
});
