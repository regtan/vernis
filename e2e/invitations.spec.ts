import AxeBuilder from "@axe-core/playwright";
import { expect, heading, newAccount, signup, test } from "./fixtures/account";
import { expectNoHorizontalScroll } from "./fixtures/inspect";
import { openMenu } from "./fixtures/menu";

test("TC-05-01 TC-05-03 発行、コピー、取り消しができる", async ({
  page,
  newContext,
}) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await signup(page, newAccount());
  await expect(heading(page, "Drops")).toBeVisible();
  await openMenu(page);
  await page.getByRole("link", { name: "招待", exact: true }).click();
  await expect(page.getByText("発行したコードはありません。")).toBeVisible();

  await page.getByRole("button", { name: "招待コードを発行する" }).click();
  const issued = page.getByRole("region", { name: "発行した招待コード" });
  const code = (await issued.locator("code").textContent()) ?? "";
  expect(code).toMatch(/^[0-9A-Z-]{23}$/);
  await page.getByRole("button", { name: "コピーする" }).click();
  await expect(issued.getByRole("status")).toHaveText("コピーしました");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  const row = page.getByRole("listitem").filter({ hasText: code.slice(-4) });
  await expect(row).toContainText("未使用");

  await page.setViewportSize({ width: 375, height: 700 });
  const axe = () =>
    new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
  expect(await axe()).toMatchObject({ violations: [], incomplete: [] });
  await expectNoHorizontalScroll(page);
  await page.reload();
  await expect(row).toBeVisible();
  await expect(page.getByText(code)).toHaveCount(0);

  const deletes: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "DELETE") deletes.push(request.url());
  });
  const open = row.getByRole("button");
  await open.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(code.slice(-4));
  expect(await axe()).toMatchObject({ violations: [], incomplete: [] });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await open.click();
  await dialog.getByRole("button", { name: "やめる" }).click();
  expect(deletes).toEqual([]);
  await open.click();
  await dialog.getByRole("button", { name: "取り消す" }).click();
  await expect(row).toContainText("取消済み");
  expect(deletes).toHaveLength(1);

  const visitor = await newContext();
  const other = await visitor.newPage();
  await signup(other, newAccount(), code);
  await expect(other.getByText("この招待コードは使えません")).toBeVisible();
});

test("上限に達したら案内し、1件取り消すと再び発行できる", async ({ page }) => {
  await signup(page, newAccount());
  await expect(heading(page, "Drops")).toBeVisible();
  await page.goto("/invitations");
  const issue = page.getByRole("button", { name: "招待コードを発行する" });
  for (let i = 1; i <= 5; i++) {
    await issue.click();
    await expect(page.getByRole("listitem")).toHaveCount(i);
  }
  await expect(issue).toBeDisabled();
  await expect(page.getByText("上限に達しています")).toBeVisible();
  await page.getByRole("listitem").first().getByRole("button").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "取り消す" })
    .click();
  await expect(issue).toBeEnabled();
});
