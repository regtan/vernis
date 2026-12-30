import { randomUUID } from "node:crypto";
import {
  type Browser,
  test as base,
  expect,
  type Page,
} from "@playwright/test";
import local from "../../apps/web/local.json" with { type: "json" };

export { expect };
export const origin = local.vars.APP_ORIGIN;
export const PASSWORD = "correct-horse-battery";

let address = 0;
/** 回数制限はIPアドレス単位のため、テストごとに分ける */
export const newContext = (browser: Browser) =>
  browser.newContext({
    baseURL: origin,
    extraHTTPHeaders: {
      "CF-Connecting-IP": `198.51.${process.pid % 250}.${++address}`,
    },
  });
export const test = base.extend({
  context: async ({ browser }, use) => {
    const context = await newContext(browser);
    await use(context);
    await context.close();
  },
});

export async function invitationCode(page: Page) {
  return (await page.request.get("/__smoke/invitation")).text();
}

export function newAccount() {
  const username = `u${randomUUID().slice(0, 12)}`;
  return {
    username,
    password: PASSWORD,
    displayName: `${username}さん`,
    email: `${username}@example.com`,
  };
}
export type Account = ReturnType<typeof newAccount>;

export async function signup(page: Page, account: Account, code?: string) {
  await page.goto("/signup");
  await page
    .getByLabel("招待コード")
    .fill(code ?? (await invitationCode(page)));
  await page.getByLabel("ID").fill(account.username);
  await page.getByLabel("パスワード").fill(account.password);
  await page.getByLabel("表示名").fill(account.displayName);
  await page.getByLabel("メールアドレス").fill(account.email);
  await page.getByRole("button", { name: "登録する" }).click();
}

export async function login(page: Page, account: Account) {
  await page.getByLabel("ID").fill(account.username);
  await page.getByLabel("パスワード").fill(account.password);
  await page.getByRole("button", { name: "ログイン" }).click();
}

export const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });
