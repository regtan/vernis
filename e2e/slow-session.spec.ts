import { expect, heading, test } from "./fixtures/account";

test("ログイン状態の確認が遅くても、待ってから画面を表示する", async ({
  page,
}) => {
  // ルーターは、1秒待っても終わらないと読み込み中の表示に切り替える
  await page.route("**/api/auth/get-session", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    await route.continue();
  });
  for (const [path, title] of [
    ["/signup", "アカウント登録"],
    ["/works", "ログイン"],
  ]) {
    await page.goto(path);
    await expect(page.getByText("読み込み中")).toBeVisible();
    await expect(heading(page, title)).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
});
