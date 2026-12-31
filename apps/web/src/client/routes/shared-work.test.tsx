// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { type SharedWork, WORK_SANDBOX } from "@vernis/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { click, showApp } from "../test-app";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const shared = (...versions: number[]): SharedWork => ({
  title: "星空",
  ownerName: "アリス",
  isOwner: false,
  latestVersionNo: Math.max(...versions),
  versions: versions.map((versionNo) => ({
    versionNo,
    contentUrl: `http://localhost:8787/v/${versionNo}`,
    createdAt: "2026-12-01T00:00:00.000Z",
  })),
});
/** 共有情報への応答を順に返す。最後の応答は繰り返す */
function serve(...replies: (() => Response | Promise<Response>)[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path !== "/api/v1/shared/s1")
        return Response.json(
          path.endsWith("/comments") ? { items: [], nextCursor: null } : [],
        );
      return (replies.length > 1 ? replies.shift() : replies[0])?.();
    }),
  );
}
const notFound = () =>
  Response.json(
    { error: { code: "NOT_FOUND", message: "x" } },
    { status: 404 },
  );
const frame = () =>
  within(screen.getByRole("main")).getByTitle<HTMLIFrameElement>("星空");
const picker = () =>
  screen.getByRole<HTMLSelectElement>("combobox", { name: "rev" });
const pick = (versionNo: number) =>
  fireEvent.change(picker(), { target: { value: `${versionNo}` } });

test("最新の版を、決めた許可だけで隔離して表示する", async () => {
  serve(() => Response.json(shared(1, 3)));
  showApp("/w/s1", null);
  await screen.findByText(/投稿者が作った内容です/);
  expect(frame().getAttribute("src")).toBe("http://localhost:8787/v/3");
  const header = screen.getByRole("banner");
  expect(header.querySelector("h1")?.title).toBe("星空");
  expect(header.contains(screen.getByTitle("アリス"))).toBe(true);
  expect(header.contains(picker())).toBe(true);
  expect(frame().getAttribute("sandbox")).toBe(WORK_SANDBOX);
  expect(WORK_SANDBOX.split(" ").sort()).toEqual([
    "allow-forms",
    "allow-modals",
    "allow-popups",
    "allow-popups-to-escape-sandbox",
    "allow-scripts",
  ]);
  expect(frame().getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(frame().hasAttribute("allow")).toBe(false);
  expect([...picker().options].map(({ text }) => text)).toEqual([
    "rev3（最新）",
    "rev1",
  ]);
  expect(screen.queryByRole("heading", { name: "リアクション" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { expanded: false }));
  screen.getByRole("heading", { name: "リアクション" });
});

test("下部パネルは閉じて始まり、開閉しても下書きとiframeを保つ", async () => {
  serve(() => Response.json(shared(1)));
  showApp("/w/s1", null);
  const toggle = await screen.findByRole("button", {
    name: "コメントとリアクションを開く（コメント 0件、リアクション 0件）",
    expanded: false,
  });
  expect(screen.queryByRole("heading", { name: "コメント" })).toBeNull();
  const original = frame();
  expect(document.activeElement).not.toBe(toggle);
  expect(toggle.textContent).toBe("");
  toggle.focus();
  fireEvent.click(toggle);
  const close = screen.getByRole("button", {
    name: "コメントとリアクションを閉じる",
  });
  expect(document.activeElement).toBe(close);
  screen.getByRole("heading", { name: "コメント" });
  fireEvent.change(screen.getByLabelText("コメントの本文"), {
    target: { value: "下書き" },
  });
  fireEvent.click(close);
  expect(document.activeElement).toBe(toggle);
  expect(document.getElementById("feedback-panel")?.hidden).toBe(true);
  fireEvent.click(toggle);
  expect(
    screen.getByRole<HTMLTextAreaElement>("textbox", { name: /コメントの本文/ })
      .value,
  ).toBe("下書き");
  expect(frame()).toBe(original);
});

test("前に選んだ版の読み込みが後から終わっても、表示は戻らない", async () => {
  serve(() => Response.json(shared(1, 2)));
  showApp("/w/s1", null);
  await waitFor(frame);
  pick(1);
  await screen.findByText("過去のrev1を表示しています。");
  const slow = frame();
  expect(slow.getAttribute("src")).toBe("http://localhost:8787/v/1");
  click("最新のrevを見る");
  fireEvent.load(slow);
  expect(frame().getAttribute("src")).toBe("http://localhost:8787/v/2");
  expect(picker().value).toBe("2");
  screen.getByText("Dropを読み込んでいます");
  fireEvent.load(frame());
  expect(screen.queryByText("Dropを読み込んでいます")).toBeNull();
});

test("切り替えたときに版がなくなっていたら、最新へ案内する", async () => {
  serve(
    () => Response.json(shared(1, 2)),
    () => Response.json(shared(2, 3)),
  );
  showApp("/w/s1", null);
  await waitFor(frame);
  pick(1);
  await screen.findByText("rev1は削除されました。");
  expect(within(screen.getByRole("main")).queryByTitle("星空")).toBeNull();
  click("最新のrevを見る");
  await waitFor(() =>
    expect(frame().getAttribute("src")).toBe("http://localhost:8787/v/3"),
  );
});

test("見ている間に閲覧できなくなったら、作品を外す", async () => {
  serve(() => Response.json(shared(1, 2)), notFound);
  showApp("/w/s1", null);
  await waitFor(frame);
  pick(1);
  await screen.findByRole("heading", { name: "Dropを表示できません" });
  expect(document.querySelector("iframe")).toBeNull();
});

test("通信に失敗したら、再試行できる", async () => {
  const fail = () => Promise.reject(new TypeError("raw"));
  serve(fail, fail, () => Response.json(shared(1)));
  showApp("/w/s1", null);
  await screen.findByRole("alert", undefined, { timeout: 3000 });
  click("再試行");
  await waitFor(frame);
});

test("大文字の共有パスは404になる", async () => {
  serve(() => Response.json(shared(1)));
  showApp("/W/s1", null);
  await screen.findByRole("heading", { name: "ページが見つかりません" });
});

test.each([{ versions: [1, 2, 3] }, { versions: [1] }])(
  "再訪時に再取得した最新版を表示する（$versions）",
  async ({ versions }) => {
    serve(
      () => Response.json(shared(1, 2)),
      () => Response.json(shared(...versions)),
    );
    const { router } = showApp("/w/s1", null);
    await waitFor(frame);
    await router.navigate({ to: "/" });
    await waitFor(() =>
      expect(within(screen.getByRole("main")).queryByTitle("星空")).toBeNull(),
    );
    await router.navigate({ to: "/w/$shareId", params: { shareId: "s1" } });
    await waitFor(() =>
      expect(frame().src).toBe(
        `http://localhost:8787/v/${Math.max(...versions)}`,
      ),
    );
  },
);
