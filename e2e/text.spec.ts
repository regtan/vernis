import type { Page } from "@playwright/test";
import { expect, heading, newAccount, signup, test } from "./fixtures/account";
import {
  comments,
  openAsGuest,
  openFeedback,
  postComment,
} from "./fixtures/work";

const script = (name: string) => `<script>${name}=1</script>`;
const ownerName = script("owner");
const guestName = script("guest");
const title = `題名${script("title")}<img src=x onerror=title=1>`;
const body = `本文 &amp; ${script("body")}\n<b>2行目</b> <img src=x onerror=body=1>`;

/** 文字列が要素として解釈されていれば、いずれかが1になる */
const executed = (page: Page) =>
  page.evaluate(() =>
    ["owner", "guest", "title", "body"].filter(
      (name) => Reflect.get(window, name) === 1,
    ),
  );
const injected = (page: Page) =>
  page.locator("script:text('=1'), img[src=x], b:text('2行目')");

test("TC-17-E01 名前、本文、タイトルのタグは、文字のまま表示する", async ({
  page,
  newContext,
}) => {
  await signup(page, { ...newAccount(), displayName: ownerName });
  await expect(heading(page, "Drops")).toBeVisible();
  await page.goto("/works/new");
  await page.getByLabel("HTMLファイル").setInputFiles({
    name: "a.html",
    mimeType: "text/html",
    buffer: Buffer.from("<p>作品"),
  });
  await page.getByLabel("タイトル").fill(title);
  await page.getByRole("button", { name: "Dropする" }).click();
  await expect(page.getByText(`「${title}」を投稿しました`)).toBeVisible();
  const list = await (await page.request.get("/api/v1/works")).json();
  const { shareUrl } = list.items[0];

  const guest = await openAsGuest(newContext, shareUrl);
  await postComment(guest, body, guestName);
  await guest.reload();
  await expect(heading(guest, title)).toBeVisible();
  await expect(guest.getByText(ownerName).first()).toBeVisible();
  expect(await guest.title()).toContain(title);
  await openFeedback(guest);
  await expect(comments(guest)).toContainText(guestName);
  expect(await comments(guest).innerText()).toContain(body);
  await page.goto("/works");
  await expect(page.getByText(title)).toBeVisible();
  for (const target of [guest, page]) {
    await expect(injected(target)).toHaveCount(0);
    expect(await executed(target)).toEqual([]);
  }
});
