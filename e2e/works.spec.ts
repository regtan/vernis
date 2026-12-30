import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  expect,
  heading,
  login,
  newAccount,
  newContext,
  signup,
  test,
} from "./fixtures/account";

const htmlFile = (body: string) => ({
  name: "sample.html",
  mimeType: "text/html",
  buffer: Buffer.from(`<!doctype html><title>朝の空</title><p>${body}</p>`),
});
const versionRow = (page: Page, no: number) =>
  page.getByRole("listitem").filter({ hasText: new RegExp(`^v${no}`) });
const isDelete = (page: Page) =>
  page.waitForResponse((response) => response.request().method() === "DELETE");

test("TC-03-03 TC-07-02 未確認の投稿者が、投稿から削除まで完了できる", async ({
  page: signupPage,
  browser,
}) => {
  const account = newAccount();
  await signup(signupPage, account);
  await expect(heading(signupPage, "作品一覧")).toBeVisible();
  await signupPage.getByRole("button", { name: "ログアウト" }).click();
  await expect(heading(signupPage, "ログイン")).toBeVisible();

  const context = await newContext(browser);
  const page = await context.newPage();
  await page.goto("/works");
  await login(page, account);
  await expect(page.getByText("作品はまだありません。")).toBeVisible();
  const notice = page.getByText("メールアドレスの確認が済んでいません");
  await expect(notice).toBeVisible();

  await page.getByRole("link", { name: "作品を投稿する" }).click();
  await page.getByLabel("HTMLファイル").setInputFiles(htmlFile("v1"));
  await expect(page.getByLabel("タイトル")).toHaveValue("朝の空");
  await page.getByRole("button", { name: "投稿する" }).click();
  const url =
    (await page
      .getByText(/^http:\/\/localhost:\d+\/w\/[\w-]{27}$/)
      .textContent()) ?? "";
  expect(url).not.toBe("");
  await page.getByRole("link", { name: "作品一覧へ" }).click();
  await page.reload();
  await expect(notice).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(1);

  await page.getByRole("link", { name: "朝の空" }).click();
  await expect(page.getByText(url)).toBeVisible();
  await page.getByLabel("作品のタイトル").fill("夜の空");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByText("タイトルを保存しました。")).toBeVisible();
  await page.goto("/works");
  await page.getByRole("link", { name: "夜の空" }).click();

  await page.getByLabel("HTMLファイル").setInputFiles(htmlFile("v2"));
  await page.getByRole("button", { name: "版を追加する" }).click();
  await expect(page.getByText("v2を追加しました。")).toBeVisible();
  await page.reload();
  await expect(versionRow(page, 2)).toContainText("最新");
  await expect(versionRow(page, 1)).toBeVisible();
  await expect(page.getByText(url)).toBeVisible();

  await page.setViewportSize({ width: 375, height: 700 });
  const check = async () => {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(axe.violations).toEqual([]);
  };
  await check();
  await page.getByRole("button", { name: "v2を削除する" }).click();
  await check();
  const versionDeleted = isDelete(page);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "削除する" })
    .click();
  expect((await versionDeleted).status()).toBe(204);
  await expect(page.getByText("v2を削除しました。")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "版", exact: true }),
  ).toBeFocused();
  await page.reload();
  await expect(versionRow(page, 2)).toContainText("削除済み");
  await expect(versionRow(page, 1)).toContainText("最新");
  await expect(page.getByText("最後の版は削除できません")).toBeVisible();
  await expect(page.getByText(url)).toBeVisible();

  const remove = page.getByRole("button", { name: "作品を削除する" });
  await remove.click();
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  await remove.click();
  const workDeleted = isDelete(page);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "削除する" })
    .click();
  expect((await workDeleted).status()).toBe(204);
  await expect(page.getByText("作品はまだありません。")).toBeVisible();
  await check();
  await page.reload();
  await expect(page.getByText("作品はまだありません。")).toBeVisible();
  await context.close();
});
