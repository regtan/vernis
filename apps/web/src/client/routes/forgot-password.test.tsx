// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { alice, click, fill, showApp } from "../test-app";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const reply = (status: number, body: unknown = {}) => {
  const fetch = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

test("使えないリンクでは再申請を案内し、成功と表示しない", async () => {
  reply(400, { code: "INVALID_TOKEN", message: "raw" });
  showApp("/reset-password#token=used", null);
  await screen.findByRole("heading", { name: "新しいパスワードの設定" });
  fill("新しいパスワード", "new-password");
  click("変更する");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "使えません",
  );
  expect(
    screen.getByRole("link", { name: "もう一度申請する" }).getAttribute("href"),
  ).toBe("/forgot-password");
  expect(screen.queryByRole("status")).toBeNull();
  expect(document.body.textContent).not.toContain("used");
});

test("トークンのないリンクも、再申請を案内する", async () => {
  showApp("/reset-password", null);
  await screen.findByRole("link", { name: "もう一度申請する" });
});

test("通信の失敗では、同じリンクのまま再試行できる", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("raw")));
  showApp("/reset-password#token=valid", null);
  await screen.findByRole("heading", { name: "新しいパスワードの設定" });
  fill("新しいパスワード", "new-password");
  click("変更する");
  await screen.findByRole("alert");
  const fetch = reply(200);
  click("変更する");
  await screen.findByRole("link", { name: "ログインする" });
  expect(fetch).toHaveBeenCalledWith(
    "/api/auth/reset-password",
    expect.objectContaining({
      body: '{"token":"valid","newPassword":"new-password"}',
    }),
  );
});

test("再設定が済むと、画面に残るログイン状態を捨てる", async () => {
  reply(200);
  showApp("/reset-password#token=valid", alice);
  fireEvent.click(await screen.findByRole("button", { name: "メニュー" }));
  await screen.findByRole("button", { name: "ログアウト" });
  fill("新しいパスワード", "new-password");
  click("変更する");
  await screen.findByRole("link", { name: "ログインする" });
  expect(screen.queryByRole("button", { name: "メニュー" })).toBeNull();
  expect(screen.queryByRole("button", { name: "ログアウト" })).toBeNull();
});

test("回数制限では、時間をおくよう案内する", async () => {
  reply(429, { message: "raw" });
  showApp("/forgot-password", null);
  await screen.findByRole("heading", { name: "パスワードの再設定" });
  fill("メールアドレス", "alice@example.com");
  click("リンクを送る");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "しばらく待って",
  );
});
