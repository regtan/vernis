import { randomUUID } from "node:crypto";
import {
  type BrowserContext,
  test as base,
  expect,
  type Page,
} from "@playwright/test";
import environments from "../apps/web/environments.json" with { type: "json" };
import { heading, login, newAccount, signup } from "./fixtures/account";
import { postComment, react, versionHtml, workFrame } from "./fixtures/work";

const { appOrigin, contentOrigin } = environments.staging;
const works = `${appOrigin}/api/v1/works`;

function credentials() {
  const username = process.env.VERNIS_STAGING_USERNAME;
  const password = process.env.VERNIS_STAGING_PASSWORD;
  if (!username || !password)
    throw new Error(
      "VERNIS_STAGING_USERNAME と VERNIS_STAGING_PASSWORD の両方が必要です",
    );
  return { username, password };
}

// タイムアウト時も所有者のセッションが閉じる前に後片付けする。
const test = base.extend<{ drop: { id?: string } }>({
  drop: async ({ page }, use) => {
    const drop: { id?: string } = {};
    try {
      await use(drop);
    } finally {
      if (drop.id) {
        const status = await page.request
          .delete(`${works}/${drop.id}`, {
            headers: { Origin: appOrigin },
            maxRedirects: 0,
          })
          .then(
            (r) => r.status(),
            () => 0,
          );
        expect([204, 404], "作成したDropの後片付け").toContain(status);
      }
    }
  },
});

test("本体のHTTPは308でHTTPSに移り、HSTSが有効", async ({ request }) => {
  const redirect = await request.get(
    `${appOrigin.replace("https:", "http:")}/`,
    { maxRedirects: 0 },
  );
  expect(redirect.status()).toBe(308);
  expect(redirect.headers().location).toBe(`${appOrigin}/`);
  const secure = await request.get("/", { maxRedirects: 0 });
  expect(secure.ok()).toBe(true);
  expect(secure.headers()["cross-origin-opener-policy"]).toBe("same-origin");
  expect(secure.headers()["strict-transport-security"]).toMatch(
    /^max-age=[1-9]\d*(;|$)/i,
  );
});

test("招待コードで登録", async ({ page, browserName }) => {
  const index = ["chromium", "firefox", "webkit"].indexOf(browserName);
  const code = process.env.VERNIS_STAGING_INVITES?.split(",")[index]?.trim();
  if (!code) {
    const reason =
      "VERNIS_STAGING_INVITES にこのエンジン用の招待コードがありません";
    console.log(reason);
    return test.skip(true, reason);
  }
  credentials();
  await signup(page, { ...newAccount(), password: randomUUID() }, code).catch(
    () => {
      throw new Error("登録フォームの操作に失敗しました");
    },
  );
  await expect(heading(page, "Drops")).toBeVisible();
});

function observeContent(context: BrowserContext) {
  const checks: Promise<boolean>[] = [];
  context.on("request", (request) => {
    if (new URL(request.url()).origin === contentOrigin)
      checks.push(
        request.headerValue("cookie").then(
          (value) => value === null,
          () => false,
        ),
      );
  });
  return async () => {
    expect(checks.length).toBeGreaterThan(0);
    expect(
      (await Promise.all(checks)).every(Boolean),
      "全作品要求でCookieなし",
    ).toBe(true);
  };
}

async function upload(page: Page, no: number) {
  await page.getByLabel("HTMLファイル").setInputFiles({
    name: "sample.html",
    mimeType: "text/html",
    buffer: Buffer.from(versionHtml(no)),
  });
}

test("TC-17-04 投稿、rev切り替え、ゲストの反応、Cookieの送信先と削除", async ({
  page,
  browser,
  drop,
}) => {
  const account = credentials();
  const checkOwner = observeContent(page.context());
  await page.goto("/login");
  await login(page, account).catch(() => {
    throw new Error("ログインフォームの操作に失敗しました");
  });
  await expect(heading(page, "Drops")).toBeVisible();
  const main = await page.goto("/works/new");
  const cookie = await main?.request().headerValue("cookie");
  expect(
    /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=[^;]+/.test(
      cookie ?? "",
    ),
    "本体への認証Cookie",
  ).toBe(true);

  await upload(page, 1);
  await expect(page.getByLabel("タイトル")).toHaveValue("朝の空");
  const [created] = await Promise.all([
    page.waitForResponse(
      (r) => r.url() === works && r.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Dropする" }).click(),
  ]);
  const { id, shareUrl } = await created.json();
  expect(id).toMatch(/^[\w-]+$/);
  drop.id = id;
  expect(created.status()).toBe(201);
  expect(new URL(shareUrl).origin).toBe(appOrigin);
  await expect(page.getByText("を投稿しました")).toBeVisible();
  const edit = `/works/${id}`;
  await page.goto(edit);
  await upload(page, 2);
  await page.getByRole("button", { name: "revを追加する" }).click();
  await expect(page.getByText("rev2を追加しました。")).toBeVisible();

  await page.goto(shareUrl);
  await expect(workFrame(page).getByText("版の目印2。")).toBeVisible();
  await page.getByRole("combobox", { name: "rev" }).selectOption("1");
  await expect(workFrame(page).getByText("版の目印1。")).toBeVisible();

  const guestContext = await browser.newContext();
  const checkGuest = observeContent(guestContext);
  try {
    const guest = await guestContext.newPage();
    const urls = new Set<string>();
    const sandbox =
      "allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox";
    for (const no of [2, 1, 2]) {
      const [response] = await Promise.all([
        guest.waitForResponse(
          (r) =>
            new URL(r.url()).origin === contentOrigin &&
            r.request().isNavigationRequest(),
        ),
        !urls.size
          ? guest.goto(shareUrl)
          : guest
              .getByRole("combobox", { name: "rev" })
              .selectOption(String(no)),
      ]);
      await expect(workFrame(guest).getByText(`版の目印${no}。`)).toBeVisible();
      await expect(guest.locator("iframe")).toHaveAttribute("sandbox", sandbox);
      expect(response.headers()["content-security-policy"]).toBe(
        `sandbox ${sandbox}; frame-ancestors ${appOrigin}`,
      );
      urls.add(response.url());
    }
    expect(urls.size).toBe(2);
    await postComment(guest, "検証用コメント", "ゲスト");
    await react(guest, "いいね", 0);
    await page.goto("/works");
    const link = page.locator(`a[href="${edit}"]`);
    await expect(
      page.getByRole("listitem").filter({ has: link }),
    ).toContainText("コメント 1件、リアクション 1件");
    await link.click();
    await page.getByRole("button", { name: "Dropを削除する" }).click();
    const [removed] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url() === `${works}/${id}` && r.request().method() === "DELETE",
      ),
      page
        .getByRole("dialog")
        .getByRole("button", { name: "削除する" })
        .click(),
    ]);
    expect(removed.status()).toBe(204);
    drop.id = undefined;
    for (const url of urls) expect((await guest.goto(url))?.status()).toBe(404);
    await checkOwner();
    await checkGuest();
  } finally {
    await guestContext.close();
  }
});
