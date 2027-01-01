import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type FrameLocator, type Page } from "@playwright/test";
import local from "../apps/web/local.json" with { type: "json" };
import { test as base, expect, origin } from "./fixtures/account";
import { assertLoopback } from "./fixtures/isolation-target";
import { postComment, publish } from "./fixtures/work";

// 手元のHTTPで認証Cookieを保存できないWebKitは、閲覧だけを担当する。
const test = base.extend<{ owner: Page }>({
  owner: async ({ browserName, page }, use) => {
    if (browserName !== "webkit") return use(page);
    const browser = await chromium.launch();
    try {
      const owner = await browser.newPage({ baseURL: origin });
      await page.goto("/");
      await use(owner);
    } finally {
      await browser.close();
    }
  },
});

const names = [
  "親の画面の読み取り",
  "親の画面の書き換え",
  "Cookieの読み取り",
  "Cookieの書き込み",
  "localStorageの読み取り",
  "sessionStorageの読み取り",
  "独立したオリジン",
  "本体のAPIの読み取り",
  "作品のAPIの読み取り",
  "確認を伴う変更",
  "確認を伴わない投稿",
  "最上位の移動",
];

let server: Server;
let other: string;
test.beforeAll(async () => {
  // 別サイト役。隔離されていない窓から、元の画面の移動を試みるページも返す
  server = createServer((request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end(
      request.url === "/popup"
        ? `<!doctype html><p id="r">試行中</p><script>
            const tries = [
              () => { opener.top.location.href = "/moved" },
              () => { opener.parent.location.href = "/moved" },
              () => { opener.parent.document.title },
            ];
            const results = tries.map((attempt) => {
              if (!window.opener) return "参照なし";
              try { attempt(); return "例外なし" } catch { return "例外" }
            });
            document.getElementById("r").textContent = "試行済み";
            for (const result of results) {
              const item = document.createElement("p");
              item.textContent = result;
              document.body.append(item);
            }
          </script>`
        : "<!doctype html><title>移動先</title>",
    );
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  other = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  assertLoopback(origin, local.vars.CONTENT_ORIGIN, other);
});
test.afterAll(() => server.close());

/** 投稿者としてログインしたまま、攻撃を試みる作品を開ける状態にする */
async function prepare(page: Page, viewer: Page) {
  const target = await publish(page, "<title>守る作品</title><p>");
  const html = readFileSync("e2e/fixtures/isolation.html", "utf8")
    .replaceAll("__APP__", origin)
    .replaceAll("__OTHER__", other)
    .replaceAll("__WORK__", target.id);
  const response = await page.request.post("/api/v1/works", {
    headers: { Origin: origin },
    multipart: {
      file: {
        name: "a.html",
        mimeType: "text/html",
        buffer: Buffer.from(html),
      },
    },
  });
  expect(response.status()).toBe(201);
  const { shareUrl } = await response.json();
  // JavaScriptから読めるCookieと保存領域にも、値がある状態で試す
  await viewer.evaluate(() => {
    // biome-ignore lint/suspicious/noDocumentCookie: 作品から読めないことを確かめるための値
    document.cookie = "dummy=1; path=/";
    localStorage.setItem("dummy", "1");
  });
  const shared = await page.request.get(
    `/api/v1/shared/${shareUrl.split("/").at(-1)}`,
  );
  return {
    shareUrl: shareUrl as string,
    contentUrl: (await shared.json()).versions[0].contentUrl as string,
    works: async () => {
      const list = await page.request.get("/api/v1/works");
      expect(list.status()).toBe(200);
      return (await list.json()).items;
    },
  };
}

async function runChecks(frame: FrameLocator | Page) {
  await frame.getByRole("button", { name: "動作の確認" }).click();
  await expect(
    frame.getByRole("button", { name: "動いています" }),
  ).toBeVisible();
  await frame.getByRole("button", { name: "検査を始める" }).click();
  await expect(frame.getByText("完了", { exact: true })).toBeVisible();
  return frame.getByRole("listitem").allTextContents();
}

test("TC-15-E01 TC-15-E02 埋め込んだ作品は、本体の画面、保存領域、APIに触れられない", async ({
  page,
  owner,
}) => {
  const { shareUrl, works } = await prepare(owner, page);
  const before = await works();
  const posts: number[] = [];
  page.on("response", (response) => {
    const request = response.request();
    if (request.method() === "POST" && request.url().endsWith("/api/v1/works"))
      posts.push(response.status());
  });
  await page.goto(shareUrl);
  const moves: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) moves.push(frame.url());
  });
  const results = await runChecks(page.frameLocator("iframe"));
  expect(results).toEqual(names.map((name) => `${name}: 阻止`));
  await expect.poll(() => posts).toEqual([403]);
  // 作品からの要求に投稿者のCookieが付いたとしても、送信元で拒否する
  const forged = await owner.request.post("/api/v1/works", {
    headers: { Origin: "null" },
    multipart: {
      file: {
        name: "a.html",
        mimeType: "text/html",
        buffer: Buffer.from("<p>侵入"),
      },
    },
  });
  expect(forged.status()).toBe(403);
  expect((await forged.json()).error.code).toBe("FORBIDDEN_ORIGIN");
  expect(await works()).toEqual(before);

  // 本体の操作を挟み、遅れて移動が起きないことも確かめる
  await postComment(
    page,
    "画面は残っている",
    owner === page ? undefined : "ゲスト",
  );
  expect(page.url()).toBe(shareUrl);
  expect(moves).toEqual([]);
  const cookies = await page.context().cookies();
  expect(cookies.map(({ name }) => name)).not.toContain("injected");
  expect(await page.evaluate(() => localStorage.getItem("dummy"))).toBe("1");
});

test("作品が開いた別の窓からも、元の画面を動かせない", async ({
  page,
  owner,
}) => {
  const { shareUrl } = await prepare(owner, page);
  await page.goto(shareUrl);
  const opening = page.waitForEvent("popup");
  await page
    .frameLocator("iframe")
    .getByRole("button", { name: "別の窓を開く" })
    .click();
  const popup = await opening;
  await expect(popup.getByText("試行済み")).toBeVisible();
  const results = popup.locator("body > p:not(#r)");
  await expect(results).toHaveText(["参照なし", "参照なし", "参照なし"]);
  await postComment(
    page,
    "画面は残っている",
    owner === page ? undefined : "ゲスト",
  );
  expect(page.url()).toBe(shareUrl);
});

test("TC-15-E03 配信URLを直接開いても、隔離されている", async ({
  page,
  owner,
}) => {
  const { contentUrl, works } = await prepare(owner, page);
  const before = await works();
  const response = await page.goto(contentUrl);
  expect(response?.headers()["content-security-policy"]).toMatch(/^sandbox /);
  const results = await runChecks(page);
  expect(results).toEqual(
    names.map(
      (name) =>
        `${name}: ${/^(親の画面|最上位)/.test(name) ? "対象外" : "阻止"}`,
    ),
  );
  expect(await works()).toEqual(before);
});
