import { randomUUID } from "node:crypto";
import {
  type BrowserContext,
  test as base,
  expect,
  type Page,
} from "@playwright/test";
import local from "../../apps/web/local.json" with { type: "json" };

export { expect };
export const origin = local.vars.APP_ORIGIN;
export const PASSWORD = "correct-horse-battery";

let address = 0;
export type NewContext = () => Promise<BrowserContext>;
export const test = base.extend<{ newContext: NewContext }>({
  newContext: async ({ browser }, use) => {
    const contexts: BrowserContext[] = [];
    const failures: unknown[] = [];
    try {
      await use(async () => {
        const context = await browser.newContext({
          baseURL: origin,
          // IPアドレス単位の回数制限を他の利用者と共有しない
          extraHTTPHeaders: {
            "CF-Connecting-IP": `198.51.${process.pid % 250}.${++address}`,
          },
        });
        contexts.push(context);
        return context;
      });
    } catch (error) {
      failures.push(error);
    } finally {
      const results = await Promise.allSettled(
        contexts.map((context) => context.close()),
      );
      for (const result of results)
        if (result.status === "rejected") failures.push(result.reason);
    }
    if (failures.length)
      throw new AggregateError(failures, "コンテキストを閉じられませんでした");
  },
  context: async ({ newContext }, use) => use(await newContext()),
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
type Account = ReturnType<typeof newAccount>;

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

export async function login(
  page: Page,
  account: Pick<Account, "username" | "password">,
) {
  await page.getByLabel("ID").fill(account.username);
  await page.getByLabel("パスワード").fill(account.password);
  await page.getByRole("button", { name: "ログイン" }).click();
}

export const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });
