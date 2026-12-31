// @vitest-environment jsdom

import { act, cleanup, screen, within } from "@testing-library/react";
import { LIMITS } from "@vernis/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fill, showApp } from "./test-app";
import { comment, failure, serveWork } from "./test-shared";

let visibility: DocumentVisibilityState;
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.stubGlobal("scrollTo", vi.fn());
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const cycle = () => advance(LIMITS.feedRefreshMs);
const setVisibility = (next: DocumentVisibilityState) =>
  act(async () => {
    visibility = next;
    document.dispatchEvent(new Event("visibilitychange"));
  });
const ids = () =>
  within(screen.getByRole("list", { name: "コメントの一覧" }))
    .getAllByRole("listitem")
    .map(({ dataset }) => dataset.row);

test("隠れている間は取得せず、戻ると両方を更新する", async () => {
  const server = serveWork([comment("1")]);
  showApp("/w/s1", null);
  await screen.findByText("本文1");
  const reads = () => [
    server.count("GET /comments"),
    server.count("GET /reactions"),
  ];
  expect(reads()).toEqual([1, 1]);
  await cycle();
  expect(reads()).toEqual([2, 2]);
  await setVisibility("hidden");
  await advance(60_000);
  expect(reads()).toEqual([2, 2]);
  server.comments = [comment("1"), comment("2")];
  await setVisibility("visible");
  await screen.findByText("本文2");
  screen.getByRole("button", { name: /開く（コメント 2件/, expanded: false });
  await cycle();
  expect(reads()).toEqual([4, 4]);
  cleanup();
  await cycle();
  expect(reads()).toEqual([4, 4]);
});

test("自動の更新を止められ、再開するとすぐに反映する", async () => {
  const server = serveWork([comment("1")]);
  showApp("/w/s1", null);
  await screen.findByText("本文1");
  await act(async () =>
    screen.getByRole("button", { name: /^コメント/, expanded: false }).click(),
  );
  const toggle = screen.getByRole("checkbox", {
    name: "他の人の反応を自動で表示する",
  });
  await act(async () => toggle.click());
  server.comments = [comment("1"), comment("2")];
  await cycle();
  await setVisibility("hidden");
  await setVisibility("visible");
  await cycle();
  expect(server.count("GET /comments")).toBe(1);
  expect(ids()).toEqual(["1"]);
  await act(async () => toggle.click());
  await screen.findByText("本文2");
  await cycle();
  expect(server.count("GET /comments")).toBe(3);
});

test("取得中に先頭が消え末尾が増えても、次の周期までにそろう", async () => {
  const server = serveWork(
    Array.from({ length: 51 }, (_, i) => comment(`${i}`)),
  );
  showApp("/w/s1", null);
  await screen.findByText("本文0");
  await act(async () =>
    screen.getByRole("button", { name: /^コメント/, expanded: false }).click(),
  );
  fill("コメントの本文", "書きかけ");
  let pages = 0;
  server.intercept = (_, path) => {
    // 2ページ目を読む直前に、他の人が変更する
    if (path === "/comments" && ++pages === 2)
      server.comments = [...server.comments.slice(1), comment("51")];
    return undefined;
  };
  await cycle();
  await cycle();
  expect(ids()).toEqual(Array.from({ length: 51 }, (_, i) => `${i + 1}`));
  expect(screen.getByLabelText<HTMLInputElement>("コメントの本文").value).toBe(
    "書きかけ",
  );
});

test("途中で失敗したら直前の一覧を残し、次の周期で取り戻す", async () => {
  const server = serveWork([comment("1")]);
  showApp("/w/s1", null);
  await screen.findByText("本文1");
  await act(async () =>
    screen.getByRole("button", { expanded: false }).click(),
  );
  server.comments = [comment("1"), comment("2")];
  server.intercept = () => failure(500, "INTERNAL_ERROR");
  await cycle();
  expect(ids()).toEqual(["1"]);
  expect(screen.queryByRole("alert")).toBeNull();
  server.intercept = undefined;
  await cycle();
  expect(ids()).toEqual(["1", "2"]);
});

test("作品が消えたら外し、版だけが消えたら最新へ案内する", async () => {
  const server = serveWork([comment("1", { versionNo: 2 })]);
  showApp("/w/s1", null);
  await screen.findByText("本文1");
  await act(async () =>
    screen.getByRole("button", { name: /^コメント/, expanded: false }).click(),
  );
  fill("コメントの本文", "書きかけ");
  server.comments = [comment("1", { versionNo: 2, versionDeleted: true })];
  if (server.work)
    server.work = {
      ...server.work,
      latestVersionNo: 1,
      versions: server.work.versions.slice(0, 1),
    };
  await cycle();
  await screen.findByText("この版（v2）は削除されました。");
  screen.getByRole("button", { name: "最新の版を見る" });
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "コメントする" })
      .disabled,
  ).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>("コメントの本文").value).toBe(
    "書きかけ",
  );
  server.work = null;
  await cycle();
  await screen.findByRole("heading", { name: "Dropを表示できません" });
  expect(screen.queryByRole("heading", { name: "コメント" })).toBeNull();
});

test("自動更新を止めても初回のリアクションは届く", async () => {
  const server = serveWork([comment("1")]);
  let release = (_: Response) => {};
  const held = new Promise<Response>((resolve) => {
    release = resolve;
  });
  server.intercept = (_, path) => (path === "/reactions" ? held : undefined);
  showApp("/w/s1", null);
  await screen.findByText("本文1");
  await act(async () =>
    screen.getByRole("button", { name: /^コメント/, expanded: false }).click(),
  );
  await act(async () => screen.getByRole("checkbox").click());
  release(Response.json(server.reactions));
  await screen.findByRole("button", { name: "いいね 2件" });
});
