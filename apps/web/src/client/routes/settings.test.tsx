// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { parseLinkSearch } from "../auth/verification";
import { alice, click, fill, showApp } from "../test-app";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const unverified = { user: { ...alice.user, emailVerified: false } };
/** セッションは固定で返し、操作だけを差し替える */
function serve(session: typeof alice, action: () => Response) {
  const fetch = vi.fn(async (path: string) =>
    path.endsWith("/get-session") ? Response.json(session) : action(),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

test("変更の申請後も入力を残し、届かない場合の再入力を案内する", async () => {
  const fetch = serve(alice, () => Response.json({ status: true }));
  showApp("/settings", alice);
  await screen.findByRole("heading", { name: "設定" });
  fill("新しいメールアドレス", "Alice@example.com");
  click("メールアドレスを変更する");
  await screen.findByText("現在と同じメールアドレスです");
  expect(fetch).not.toHaveBeenCalledWith(
    "/api/auth/change-email",
    expect.anything(),
  );
  fill("新しいメールアドレス", "new@example.com");
  click("メールアドレスを変更する");
  expect((await screen.findByRole("status")).textContent).toContain(
    "new@example.com に確認メールを送信できる場合",
  );
  expect(screen.getByRole("status").textContent).toContain("再入力");
  expect(
    screen.getByLabelText<HTMLInputElement>("新しいメールアドレス").value,
  ).toBe("new@example.com");
  screen.getByText("alice@example.com");
  screen.getByText("確認済み");
});

test("現在のパスワードの誤りを、該当する欄に示す", async () => {
  serve(alice, () =>
    Response.json({ code: "INVALID_PASSWORD" }, { status: 400 }),
  );
  showApp("/settings", alice);
  await screen.findByRole("heading", { name: "設定" });
  fill("現在のパスワード", "wrong");
  fill("新しいパスワード", "new-password");
  click("パスワードを変更する");
  const current = screen.getByLabelText("現在のパスワード");
  await waitFor(() => expect(document.activeElement).toBe(current));
  screen.getByText("現在のパスワードが違います。");
  expect(
    screen.queryByText(
      "パスワードを変更しました。ほかの端末からログアウトしました。",
    ),
  ).toBeNull();
});

test("確認リンクの失敗では、確認済みと表示せず再送を案内する", async () => {
  serve(unverified, () => Response.json({ status: true }));
  showApp("/settings?verified=1&error=TOKEN_EXPIRED", unverified);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "もう一度送って",
  );
  expect(screen.queryByText("メールアドレスを確認しました。")).toBeNull();
  click("確認メールを再送する");
  await screen.findByText(/確認メールを送りました/);
});

test("未確認の投稿者だけに、保護する画面で確認を促す", async () => {
  serve(unverified, () => Response.json({}));
  showApp("/works", unverified);
  await screen.findByRole("complementary", { name: "メールアドレスの確認" });
  cleanup();
  showApp("/works", alice);
  await screen.findByRole("heading", { name: "作品一覧" });
  expect(screen.queryByRole("complementary")).toBeNull();
});

test("確認リンクの結果を、検索パラメーターから読む", () => {
  expect(parseLinkSearch({})).toEqual({});
  expect(parseLinkSearch({ verified: 1 })).toEqual({ verified: "verified" });
  expect(parseLinkSearch({ verified: 1, error: "INVALID_TOKEN" })).toEqual({
    verified: "failed",
  });
  expect(parseLinkSearch({ verified: "failed" })).toEqual({
    verified: "failed",
  });
});
