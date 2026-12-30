import {
  expect,
  heading,
  login,
  newAccount,
  newContext,
  signup,
  test,
} from "./fixtures/account";
import { mailbox, select } from "./fixtures/mailbox";

test("TC-03-01 TC-03-02 TC-03-E02 確認済みの宛先に届くリンクで再設定できる", async ({
  page,
  browser,
}) => {
  const account = newAccount();
  await signup(page, account);
  await expect(heading(page, "作品一覧")).toBeVisible();
  const mails = mailbox(page.request);
  const confirm = await mails.link(account.email, "verify");

  const visitor = await newContext(browser);
  const other = await visitor.newPage();
  const request = async (email: string) => {
    await other.goto("/forgot-password");
    await other.getByLabel("メールアドレス").fill(email);
    await other.getByRole("button", { name: "リンクを送る" }).click();
    const status = other.getByRole("status");
    await expect(status).toContainText("受け付けました");
    return status.textContent();
  };
  const unverified = await request(account.email);
  const unknown = await request("nobody@example.com");
  expect(unknown).toBe(unverified);

  await page.goto(confirm);
  const verified = await request(account.email);
  expect(verified).toBe(unverified);
  const link = await mails.link(account.email, "reset");
  expect(select(await mails.all(), 0, account.email, "reset")).toHaveLength(1);

  const second = await visitor.newPage();
  await other.goto(link);
  await second.goto(link);
  const submit = async (target: typeof other, password: string) => {
    await target.getByLabel("新しいパスワード").fill(password);
    await target.getByRole("button", { name: "変更する" }).click();
  };
  await submit(other, "first-new-password");
  await other.getByRole("link", { name: "ログインする" }).click();
  await submit(second, "second-new-password");
  await expect(second.getByRole("alert")).toContainText("使えません");

  await login(other, account);
  await expect(other.getByRole("alert")).toBeVisible();
  await login(other, { ...account, password: "first-new-password" });
  await expect(heading(other, "作品一覧")).toBeVisible();
  await page.goto("/works");
  await expect(heading(page, "ログイン")).toBeVisible();
  await visitor.close();
});
