import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  heading,
  login,
  newAccount,
  signup,
  test,
} from "./fixtures/account";
import { expectNoHorizontalScroll } from "./fixtures/inspect";
import { mailbox, select } from "./fixtures/mailbox";
import { openMenu } from "./fixtures/menu";

test("TC-01-01 TC-02-01 TC-02-02 登録、ログアウト、ログインができる", async ({
  page,
}) => {
  const account = newAccount();
  await signup(page, account);
  await expect(heading(page, "Drops")).toBeVisible();
  await expect(page).toHaveURL("/works");
  const mails = mailbox(page.request);
  await mails.link(account.email, "verify");
  expect(select(await mails.all(), 0, account.email, "verify")).toHaveLength(1);
  const [cookie, ...rest] = await page.context().cookies();
  expect(rest).toEqual([]);
  expect(cookie).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
  });

  await openMenu(page);
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(heading(page, "ログイン")).toBeVisible();
  await page.goto("/works");
  await expect(page).toHaveURL("/login?next=%2Fworks");
  await expect(heading(page, "Drops")).toHaveCount(0);

  await login(page, account);
  await expect(heading(page, "Drops")).toBeVisible();
  await page.reload();
  await expect(heading(page, "Drops")).toBeVisible();
});

test("TC-02-E01 誤ったパスワードではログインできず、外部へも移らない", async ({
  page,
}) => {
  const account = newAccount();
  await signup(page, account);
  await expect(heading(page, "Drops")).toBeVisible();
  await openMenu(page);
  await page.getByRole("button", { name: "ログアウト" }).click();
  await page.goto("/login?next=https%3A%2F%2Fevil.example.com%2F");
  await login(page, { ...account, password: "wrong-password" });
  await expect(page.getByRole("alert")).toHaveText(
    "IDまたはパスワードが違います。",
  );
  expect(await page.context().cookies()).toEqual([]);
  await login(page, account);
  await expect(page).toHaveURL("/works");
});

for (const [path, title] of [
  ["/login", "ログイン"],
  ["/signup", "アカウント登録"],
]) {
  test(`${path} は375pxに収まり、誤りの表示にもアクセシビリティの違反がない`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await page.goto(path);
    await expect(heading(page, title)).toBeVisible();
    await page.getByLabel("ID").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator('[aria-invalid="true"]').first()).toBeFocused();
    await expectNoHorizontalScroll(page);
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(axe.violations).toEqual([]);
    expect(axe.incomplete).toEqual([]);
  });
}
