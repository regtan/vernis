// @vitest-environment jsdom

import { cleanup, screen, waitFor, within } from "@testing-library/react";
import type { OwnedWork } from "@vernis/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sessionQuery } from "../auth/session";
import { alice, click, showApp, work } from "../test-app";
import { worksQuery } from "../works";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const page = (items: OwnedWork[], nextCursor: string | null = null) =>
  Response.json({ items, nextCursor });
const rows = () => screen.getAllByRole("listitem");

test("0件なら案内し、投稿へのリンクを残す", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => page([])),
  );
  showApp("/works", alice);
  await screen.findByText("Dropはまだありません。");
  expect(
    screen.getByRole("link", { name: "New Drop" }).getAttribute("href"),
  ).toBe("/works/new");
});

test("タイトルのリンクは1つで、最新版を操作できない枠に表示する", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => page([work()])),
  );
  showApp("/works", alice);
  await screen.findByRole("link", { name: "星空" });
  const frame = rows()[0].querySelector("iframe");
  expect(frame?.src).toBe(work().contentUrl);
  expect(frame?.getAttribute("sandbox")).toBe("allow-scripts");
  expect(frame?.tabIndex).toBe(-1);
  expect(frame?.closest('[inert][aria-hidden="true"]')).toBeTruthy();
});

test("非公開の作品と、0件の件数を示す", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => page([work({ hidden: true })])),
  );
  showApp("/works", alice);
  await screen.findByText("非公開");
  expect(rows()[0].querySelector('[inert][aria-hidden="true"]')).toBeTruthy();
  expect(rows()[0].querySelector("iframe")).toBeNull();
  expect(rows()[0].textContent).toContain("コメント 0件、リアクション 0件");
  expect(screen.queryByText("Dropはまだありません。")).toBeNull();
});

test("取得に失敗したら、0件とは区別して再試行できる", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json(
        { error: { code: "INTERNAL_ERROR", message: "x" } },
        { status: 500 },
      ),
    )
    .mockResolvedValue(page([work()]));
  vi.stubGlobal("fetch", fetch);
  showApp("/works", alice);
  await screen.findByRole("alert");
  expect(screen.queryByText("Dropはまだありません。")).toBeNull();
  click("再試行");
  await screen.findByRole("link", { name: "星空" });
});

test("続きの取得に失敗しても先頭を残し、再試行した行を操作できる", async () => {
  const first = work();
  const second = work({
    id: "w2",
    title: "夜明け",
    shareUrl: "http://localhost:5173/w/second",
    commentCount: 2,
    reactionCount: 3,
  });
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  let failures = 1;
  const fetch = vi.fn(async (path: string) => {
    if (!path.includes("cursor=")) return page([first], "次");
    if (failures-- > 0)
      return Response.json(
        { error: { code: "INTERNAL_ERROR", message: "x" } },
        { status: 500 },
      );
    // 間に投稿があると、前のページの作品がもう一度届く
    return page([first, second]);
  });
  vi.stubGlobal("fetch", fetch);
  const { router } = showApp("/works", alice);
  await screen.findByRole("link", { name: "星空" });
  click("続きを表示");
  await screen.findByRole("alert");
  expect(rows()).toHaveLength(1);
  click("再試行");
  await screen.findByRole("link", { name: "夜明け" });
  expect(rows()).toHaveLength(2);
  expect(fetch.mock.calls.at(-1)?.[0]).toContain(
    `cursor=${encodeURIComponent("次")}`,
  );
  expect(rows()[1].textContent).toContain("コメント 2件、リアクション 3件");
  click("「夜明け」のURLをコピーする");
  await within(rows()[1]).findByText("「夜明け」のURLをコピーしました");
  expect(writeText).toHaveBeenCalledWith(second.shareUrl);
  screen.getByRole("link", { name: "夜明け" }).click();
  await waitFor(() => expect(router.state.location.pathname).toBe("/works/w2"));
});

test("401の後、別の利用者の一覧を待つ間に前の作品を見せない", async () => {
  let release = (_: Response) => {};
  const held = new Promise<Response>((resolve) => {
    release = resolve;
  });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(page([work()]))
      .mockResolvedValueOnce(
        Response.json(
          { error: { code: "UNAUTHENTICATED", message: "x" } },
          { status: 401 },
        ),
      )
      .mockReturnValue(held),
  );
  const { client, router } = showApp("/works", alice);
  await screen.findByText("星空");
  await client.invalidateQueries({ queryKey: worksQuery.queryKey });
  await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  client.setQueryData(sessionQuery.queryKey, {
    user: { ...alice.user, name: "ボブ", email: "bob@example.com" },
  });
  await router.navigate({ to: "/works" });
  await waitFor(() =>
    expect(client.isFetching({ queryKey: worksQuery.queryKey })).toBe(1),
  );
  expect(screen.queryByText("星空")).toBeNull();
  expect(client.getQueryData(worksQuery.queryKey)).toBeUndefined();
  release(page([]));
  await screen.findByText("Dropはまだありません。");
});
