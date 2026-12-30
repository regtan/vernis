// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { safeNext, sessionQuery } from "../auth/session";
import { createQueryClient } from "../queries";
import { createAppRouter } from "../router";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const session = {
  user: { name: "アリス", email: "alice@example.com", emailVerified: true },
};
function show(path: string, current: typeof session | null) {
  const client = createQueryClient();
  client.setQueryData(sessionQuery.queryKey, current);
  const router = createAppRouter(
    client,
    createMemoryHistory({ initialEntries: [path] }),
  );
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { client, router };
}
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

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
  show("/signup", null);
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
  show("/signup", null);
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
  const { client, router } = show("/works", session);
  fireEvent.click(await screen.findByRole("button", { name: "ログアウト" }));
  await screen.findByRole("alert");
  expect(router.state.location.pathname).toBe("/works");
  expect(client.getQueryData(sessionQuery.queryKey)).toEqual(session);
});

test("ログイン済みでログイン画面を開くと、戻り先へ移る", async () => {
  const { router } = show("/login?next=https://evil.example.com", session);
  await screen.findByRole("heading", { name: "作品一覧" });
  expect(router.state.location.pathname).toBe("/works");
});
