import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  expect,
  heading,
  login,
  newAccount,
  signup,
  test,
} from "./fixtures/account";
import { expectNoHorizontalScroll } from "./fixtures/inspect";
import { openMenu } from "./fixtures/menu";
import { publish, versionHtml } from "./fixtures/work";

const htmlFile = (body: string) => ({
  name: "sample.html",
  mimeType: "text/html",
  buffer: Buffer.from(
    `<!doctype html><html lang="ja"><title>朝の空</title><p>${body}</p>`,
  ),
});
const versionRow = (page: Page, no: number) =>
  page.getByRole("listitem").filter({ hasText: new RegExp(`^rev${no}`) });
const isDelete = (page: Page) =>
  page.waitForResponse((response) => response.request().method() === "DELETE");

test("TC-03-03 TC-07-02 未確認の投稿者が、投稿から削除まで完了できる", async ({
  page: signupPage,
  newContext,
}) => {
  const account = newAccount();
  await signup(signupPage, account);
  await expect(heading(signupPage, "Drops")).toBeVisible();
  await openMenu(signupPage);
  await signupPage.getByRole("button", { name: "ログアウト" }).click();
  await expect(heading(signupPage, "ログイン")).toBeVisible();

  const context = await newContext();
  const page = await context.newPage();
  await page.goto("/works");
  await login(page, account);
  await expect(page.getByText("Dropはまだありません。")).toBeVisible();
  const notice = page.getByText("メールアドレスの確認が済んでいません");
  await expect(notice).toBeVisible();

  await page.getByRole("link", { name: "New Drop" }).click();
  await page.getByLabel("HTMLファイル").setInputFiles(htmlFile("v1"));
  await expect(page.getByLabel("タイトル")).toHaveValue("朝の空");
  await page.getByRole("button", { name: "Dropする" }).click();
  const url =
    (await page
      .getByText(/^http:\/\/localhost:\d+\/w\/[\w-]{27}$/)
      .textContent()) ?? "";
  expect(url).not.toBe("");
  await page.getByRole("link", { name: "Dropsへ" }).click();
  await page.reload();
  await expect(notice).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(1);

  await page.getByRole("link", { name: "朝の空" }).click();
  await expect(page.getByText(url)).toBeVisible();
  await page.getByLabel("Dropのタイトル").fill("夜の空");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByText("タイトルを保存しました。")).toBeVisible();
  await page.goto("/works");
  await page.getByRole("link", { name: "夜の空" }).click();

  await page.getByLabel("HTMLファイル").setInputFiles(htmlFile("v2"));
  await page.getByRole("button", { name: "revを追加する" }).click();
  await expect(page.getByText("rev2を追加しました。")).toBeVisible();
  await page.reload();
  await expect(versionRow(page, 2)).toContainText("最新");
  await expect(versionRow(page, 1)).toBeVisible();
  await expect(page.getByText(url)).toBeVisible();

  await page.setViewportSize({ width: 375, height: 700 });
  const check = async () => {
    await expectNoHorizontalScroll(page);
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(axe.violations).toEqual([]);
    expect(axe.incomplete).toEqual([]);
  };
  await check();
  await page.getByRole("button", { name: "rev2を削除する" }).click();
  await check();
  const versionDeleted = isDelete(page);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "削除する" })
    .click();
  expect((await versionDeleted).status()).toBe(204);
  await expect(page.getByText("rev2を削除しました。")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "rev", exact: true }),
  ).toBeFocused();
  await page.reload();
  await expect(versionRow(page, 2)).toContainText("削除済み");
  await expect(versionRow(page, 1)).toContainText("最新");
  await expect(page.getByText("最後のrevは削除できません")).toBeVisible();
  await expect(page.getByText(url)).toBeVisible();

  const remove = page.getByRole("button", { name: "Dropを削除する" });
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
  await expect(page.getByText("Dropはまだありません。")).toBeVisible();
  await check();
  await page.reload();
  await expect(page.getByText("Dropはまだありません。")).toBeVisible();
});

test("TC-07-01 Dropsのサムネイルは最新版を表示し、ダイアログを開かない", async ({
  page,
}) => {
  const dialogs: string[] = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  await publish(
    page,
    versionHtml(1),
    versionHtml(
      2,
      '<script>alert("一覧");document.querySelector("p").append("実行済み")</script>',
    ),
  );
  await page.goto("/works");
  const frame = page.locator('iframe[title="作品のサムネイル"]');
  await expect(frame.contentFrame().locator("body")).toContainText(
    "版の目印2。",
  );
  await expect(frame.contentFrame().locator("body")).toHaveText(
    "版の目印2。実行済み",
    { useInnerText: true },
  );
  expect(dialogs).toEqual([]);
  const bounds = () =>
    frame.evaluate((el) => {
      const { width, height, x, y } = el.getBoundingClientRect();
      return { width, height, x, y };
    });
  await expect.poll(async () => (await bounds()).width).toBeCloseTo(224, 0);
  await page.setViewportSize({ width: 320, height: 740 });
  await expectNoHorizontalScroll(page);
  const box = await bounds();
  expect(box.width / box.height).toBeCloseTo(1.6);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(heading(page, "Edit Drop")).toBeVisible();
  await page.getByLabel("HTMLファイル").setInputFiles(htmlFile("v3"));
  await page.getByRole("button", { name: "revを追加する" }).click();
  await expect(page.getByText("rev3を追加しました。")).toBeVisible();
  await page.getByRole("link", { name: "Dropsへ戻る" }).click();
  await expect(frame.contentFrame().getByText("v3")).toBeVisible();
  expect(dialogs).toEqual([]);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
});
