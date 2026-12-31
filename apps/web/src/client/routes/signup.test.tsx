// @vitest-environment jsdom
import { CancelledError, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  forgetSession,
  refreshSession,
  safeNext,
  sessionQuery,
} from "../auth/session";
import { createQueryClient } from "../queries";
import { createApp } from "../router";
import { alice, fill, showApp } from "../test-app";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
test("戻り先は本体の中のパスだけを使う", () => {
  expect(safeNext("/works/1?a=b#c")).toBe("/works/1?a=b#c");
  for (const value of [
    undefined,
    "",
    "works",
    "https://evil.example.com/",
    "//evil.example.com",
    "/\\evil.example.com",
    "/\t/evil.example.com",
    "/.//evil.example.com",
    "javascript:alert(1)",
  ])
    expect(safeNext(value)).toBe("/works");
});

test("不正な入力は送信せず、最初の不正な欄に移る", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  showApp("/signup", null);
  await screen.findByRole("heading", { name: "アカウント登録" });
  fill("招待コード", "CODE");
  fill("ID", "a.b");
  fireEvent.click(screen.getByRole("button", { name: "登録する" }));
  const username = screen.getByLabelText("ID");
  await waitFor(() => expect(document.activeElement).toBe(username));
  const describedBy = username.getAttribute("aria-describedby") ?? "";
  expect(
    describedBy
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent)
      .join(),
  ).toContain("3〜30文字で入力");
  expect(
    screen.getByLabelText("招待コード").getAttribute("aria-invalid"),
  ).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test("登録の重複を該当する欄に示し、送信中は再送しない", async () => {
  let finish = (_: Response) => {};
  const fetch = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal("fetch", fetch);
  showApp("/signup", null);
  await screen.findByRole("heading", { name: "アカウント登録" });
  fill("招待コード", "CODE");
  fill("ID", "alice");
  fill("パスワード", "password");
  fill("表示名", "アリス");
  fill("メールアドレス", "alice@example.com");
  const button = screen.getByRole<HTMLButtonElement>("button", {
    name: "登録する",
  });
  fireEvent.click(button);
  fireEvent.submit(button.form as HTMLFormElement);
  await waitFor(() => expect(button.disabled).toBe(true));
  expect(fetch).toHaveBeenCalledOnce();
  finish(
    Response.json(
      { error: { code: "EMAIL_TAKEN", message: "raw" } },
      { status: 409 },
    ),
  );
  const email = screen.getByLabelText<HTMLInputElement>("メールアドレス");
  await waitFor(() => expect(document.activeElement).toBe(email));
  screen.getByText("このメールアドレスはすでに登録されています。");
  expect(email.value).toBe("alice@example.com");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("ログアウトに失敗したら、終了扱いにしない", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("raw")));
  const { client, router } = showApp("/works", alice);
  fireEvent.click(await screen.findByRole("button", { name: "メニュー" }));
  fireEvent.click(await screen.findByRole("button", { name: "ログアウト" }));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
  expect(screen.getByRole("alert").textContent).toContain(
    "ログアウトできませんでした",
  );
  expect(router.state.location.pathname).toBe("/works");
  expect(client.getQueryData(sessionQuery.queryKey)).toEqual(alice);
});

test("ログイン済みでログイン画面を開くと、戻り先へ移る", async () => {
  const { router } = showApp("/login?next=https://evil.example.com", alice);
  await screen.findByRole("heading", { name: "Drops" });
  expect(router.state.location.pathname).toBe("/works");
});

function delaySession() {
  let finish = (_: Response) => {};
  const fetch = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal("fetch", fetch);
  return {
    fetch,
    respond: (session: typeof alice | null) => finish(Response.json(session)),
  };
}

test.each([
  ["/signup", "アカウント登録"],
  ["/works", "ログイン"],
])(
  "%sで読み込み中に切り替わってもログイン状態の確認を待つ",
  async (path, name) => {
    const { fetch, respond } = delaySession();
    const { client, router } = createApp(
      createMemoryHistory({ initialEntries: [path] }),
    );
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
      { reactStrictMode: true },
    );
    await screen.findByText("読み込み中", {}, { timeout: 3000 });
    respond(null);
    await screen.findByRole("heading", { name }, { timeout: 3000 });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(fetch).toHaveBeenCalledOnce();
  },
);

test.each([
  { action: "再取得", update: refreshSession, current: alice, old: null },
  { action: "ログアウト", update: forgetSession, current: null, old: alice },
])(
  "$action後に古い応答が届いてもログイン状態を上書きしない",
  async ({ update, current, old }) => {
    const client = createQueryClient();
    const { fetch, respond } = delaySession();
    const pending = client.fetchQuery(sessionQuery);
    const cancelled = expect(pending).rejects.toBeInstanceOf(CancelledError);
    fetch.mockResolvedValueOnce(Response.json(current));
    await update(client);
    await cancelled;
    expect(client.getQueryData(sessionQuery.queryKey)).toEqual(current);
    respond(old);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(client.getQueryData(sessionQuery.queryKey)).toEqual(current);
  },
);
