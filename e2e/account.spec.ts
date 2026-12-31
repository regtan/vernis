import {
  expect,
  heading,
  login,
  newAccount,
  signup,
  test,
} from "./fixtures/account";
import { mailbox } from "./fixtures/mailbox";
import { openMenu } from "./fixtures/menu";
import { ops } from "./fixtures/ops";

test("運営者の発行から、仲間の登録、再設定後のログインまで通る", async ({
  page,
  newContext,
}) => {
  test.setTimeout(60_000);
  const output = ops("invite:create", "--local");
  const code = output.match(/招待コード: (\S+)/)?.[1];
  expect(code).toBeDefined();

  const alice = newAccount();
  await signup(page, alice, code);
  await expect(heading(page, "Drops")).toBeVisible();
  const mails = mailbox(page.request);
  await page.goto(await mails.link(alice.email, "verify"));
  await expect(page.getByRole("status")).toHaveText(
    "メールアドレスを確認しました。",
  );

  await openMenu(page);
  await page.getByRole("link", { name: "招待", exact: true }).click();
  await page.getByRole("button", { name: "招待コードを発行する" }).click();
  const invitation = await page
    .getByRole("region", { name: "発行した招待コード" })
    .locator("code")
    .textContent();
  const friendContext = await newContext();
  const friend = await friendContext.newPage();
  const bob = newAccount();
  await signup(friend, bob, invitation ?? "");
  await expect(heading(friend, "Drops")).toBeVisible();
  await friend.goto("/settings");
  await expect(friend.getByText(bob.email, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("listitem")).toContainText("使用済み");

  await openMenu(page);
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(heading(page, "ログイン")).toBeVisible();
  await page.goto("/works");
  await expect(heading(page, "ログイン")).toBeVisible();

  const position = await mails.position();
  await page.getByRole("link", { name: "パスワードを忘れた方" }).click();
  await page.getByLabel("メールアドレス").fill(alice.email);
  await page.getByRole("button", { name: "リンクを送る" }).click();
  await page.goto(await mails.link(alice.email, "reset", position));
  const password = "changed-password";
  await page.getByLabel("新しいパスワード").fill(password);
  await page.getByRole("button", { name: "変更する" }).click();
  await page.getByRole("link", { name: "ログインする" }).click();
  await login(page, { ...alice, password });
  await expect(heading(page, "Drops")).toBeVisible();

  await friend.goto("/works");
  await expect(heading(friend, "Drops")).toBeVisible();
});
