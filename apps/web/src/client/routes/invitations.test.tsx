// @vitest-environment jsdom

import { cleanup, screen, waitFor } from "@testing-library/react";
import type { Invitation, InvitationStatus } from "@vernis/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { alice, click, showApp } from "../test-app";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const row = (codeHint: string, status: InvitationStatus): Invitation => ({
  id: codeHint,
  codeHint,
  status,
  createdAt: "2026-12-01T00:00:00.000Z",
  expiresAt: "2026-12-31T00:00:00.000Z",
});
const page = (items: Invitation[]) =>
  Response.json({
    items,
    nextCursor: null,
    available: 5 - items.filter((item) => item.status === "unused").length,
  });
const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });

test("未使用の行だけ取り消せる", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      page([
        row("AAAA", "unused"),
        row("BBBB", "used"),
        row("CCCC", "revoked"),
        row("DDDD", "expired"),
      ]),
    ),
  );
  showApp("/invitations", alice);
  await screen.findByText("使用済み");
  for (const label of ["未使用", "取消済み", "期限切れ"])
    screen.getByText(label);
  expect(screen.getAllByRole("button", { name: /を取り消す$/ })).toHaveLength(
    1,
  );
  button("末尾 AAAA を取り消す");
  expect(button("招待コードを発行する").disabled).toBe(false);
});

test("未使用が5件あると発行できず、取り消しを案内する", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      page(["A", "B", "C", "D", "E"].map((hint) => row(hint, "unused"))),
    ),
  );
  showApp("/invitations", alice);
  await screen.findByText(/上限に達しています/);
  expect(button("招待コードを発行する").disabled).toBe(true);
});

test("発行の応答が届かなければ、自動で発行し直さず一覧を確かめる", async () => {
  const fetch = vi.fn(async (_: string, init: RequestInit) => {
    if (init.method === "POST") throw new TypeError("raw");
    return page([]);
  });
  vi.stubGlobal("fetch", fetch);
  showApp("/invitations", alice);
  await screen.findByText("発行したコードはありません。");
  click("招待コードを発行する");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "確認できませんでした",
  );
  const count = (method: string) =>
    fetch.mock.calls.filter(([, init]) => init.method === method).length;
  await waitFor(() => expect(count("GET")).toBe(2));
  expect(count("POST")).toBe(1);
});

test("発行したコードを、閉じた後のキャッシュに残さない", async () => {
  const code = "SECRE-TCODE-00000-0AAAA";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_: string, init: RequestInit) =>
      init.method === "POST"
        ? Response.json({ ...row("AAAA", "unused"), code }, { status: 201 })
        : page([row("AAAA", "unused")]),
    ),
  );
  const { client } = showApp("/invitations", alice);
  await screen.findByText("未使用");
  click("招待コードを発行する");
  await screen.findByText(code);
  click("閉じる");
  await waitFor(() => expect(screen.queryByText(code)).toBeNull());
  const cached = [
    ...client.getQueryCache().getAll(),
    ...client.getMutationCache().getAll(),
  ].map(({ state }) => state.data);
  expect(JSON.stringify(cached)).not.toContain(code);
});

test("最初のページに未使用が1件でも残り枠がなければ発行できない", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        items: [row("AAAA", "unused")],
        nextCursor: "next",
        available: 0,
      }),
    ),
  );
  showApp("/invitations", alice);
  await screen.findByText(/上限に達しています/);
  expect(button("招待コードを発行する").disabled).toBe(true);
});
