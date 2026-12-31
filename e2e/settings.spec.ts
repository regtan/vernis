import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  heading,
  login,
  newAccount,
  PASSWORD,
  signup,
  test,
} from "./fixtures/account";
import { expectNoHorizontalScroll } from "./fixtures/inspect";
import { mailbox } from "./fixtures/mailbox";
import { openMenu } from "./fixtures/menu";

test("TC-01-02 TC-03-03 TC-04-02 TC-04-03 未確認から確認、アドレス変更までできる", async ({
  page,
}) => {
  const account = newAccount();
  await signup(page, account);
  const mails = mailbox(page.request);
  const first = await mails.link(account.email, "verify");
  await page.getByRole("link", { name: "設定を開く" }).click();
  await expect(heading(page, "設定")).toBeVisible();
  await expect(page.getByText("未確認", { exact: true })).toBeVisible();

  const position = await mails.position();
  await page.getByRole("button", { name: "確認メールを再送する" }).click();
  await expect(page.getByRole("status")).toContainText("送りました");
  await page.goto(await mails.link(account.email, "verify", position));
  await expect(page.getByRole("status")).toHaveText(
    "メールアドレスを確認しました。",
  );
  await expect(page.getByText("確認済み", { exact: true })).toBeVisible();

  const next = `new-${account.email}`;
  const current = page.getByLabel("現在のパスワード（メールアドレス変更用）");
  await page.getByLabel("新しいメールアドレス").fill(next);
  await current.fill("wrong-password");
  await page.getByRole("button", { name: "メールアドレスを変更する" }).click();
  await expect(current).toHaveAccessibleDescription(
    "現在のパスワードが違います。",
  );
  await expect(page.getByText(account.email, { exact: true })).toBeVisible();
  await page.reload();
  expect((await mails.all()).some((mail) => mail.to === next)).toBe(false);
  await expect(page.getByText(account.email, { exact: true })).toBeVisible();
  await page.getByLabel("新しいメールアドレス").fill(next);
  await current.fill(PASSWORD);
  await page.getByRole("button", { name: "メールアドレスを変更する" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: `${next} に確認メールを送信できる場合` }),
  ).toBeVisible();
  await expect(current).toHaveValue("");
  await expect(page.getByLabel("新しいメールアドレス")).toHaveValue(next);
  const link = await mails.link(next, "change");
  await page.goto(link.replace("token=", "token=broken"));
  await expect(page.getByRole("alert")).toContainText("確認できませんでした");
  await expect(page.getByText(account.email, { exact: true })).toBeVisible();
  await page.goto(link);
  await expect(page.getByText(next, { exact: true })).toBeVisible();
  await expect(page.getByText("確認済み", { exact: true })).toBeVisible();
  // 変更前のアドレスに送った確認リンクは、もう使えない
  await page.goto(first);
  await expect(page.getByRole("alert")).toContainText("確認できませんでした");
});

test("TC-04-01 TC-04-E01 現在のパスワードが正しいときだけ変更できる", async ({
  page,
  newContext,
}) => {
  const account = newAccount();
  await signup(page, account);
  await expect(heading(page, "Drops")).toBeVisible();
  await page.goto("/settings");
  const other = await (await newContext()).newPage();
  await other.goto("/login");
  await login(other, account);
  await expect(heading(other, "Drops")).toBeVisible();
  const change = async (current: string) => {
    await page.getByLabel("現在のパスワード（パスワード変更用）").fill(current);
    await page.getByLabel("新しいパスワード").fill("another-password");
    await page.getByRole("button", { name: "パスワードを変更する" }).click();
  };
  await change("wrong-password");
  await expect(page.getByText("現在のパスワードが違います。")).toBeVisible();
  await other.goto("/settings");
  await expect(heading(other, "設定")).toBeVisible();
  await change(PASSWORD);
  await expect(page.getByRole("status")).toHaveText(
    "パスワードを変更しました。ほかの端末からログアウトしました。",
  );
  await expect(
    page.getByLabel("現在のパスワード（パスワード変更用）"),
  ).toHaveValue("");
  await other.reload();
  await expect(heading(other, "ログイン")).toBeVisible();
  await page.reload();
  await expect(heading(page, "設定")).toBeVisible();
  await openMenu(page);
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(heading(page, "ログイン")).toBeVisible();
  await login(page, account);
  await expect(page.getByRole("alert")).toBeVisible();
  await login(page, { ...account, password: "another-password" });
  await expect(heading(page, "Drops")).toBeVisible();
});

test("設定画面は375pxに収まり、アクセシビリティの違反がない", async ({
  page,
}) => {
  await signup(page, newAccount());
  await expect(heading(page, "Drops")).toBeVisible();
  await page.setViewportSize({ width: 375, height: 700 });
  for (const path of ["/works", "/settings", "/forgot-password"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(axe.violations).toEqual([]);
    expect(axe.incomplete).toEqual([]);
  }
});
