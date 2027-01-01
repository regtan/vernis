// @vitest-environment jsdom

import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { contactEmail } from "../contact";
import { alice, click, fill, showApp } from "../test-app";
import { comment, failure, serveWork } from "../test-shared";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
  // Nodeが同じ名前を先に定義しており、jsdomのものが使えない
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, text: string) => saved.set(key, text),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const rows = () =>
  within(screen.getByRole("list", { name: "コメントの一覧" })).getAllByRole(
    "listitem",
  );
const value = (label: string) =>
  screen.getByLabelText<HTMLInputElement>(label).value;
async function open(session: Parameters<typeof showApp>[1] = null) {
  showApp("/w/s1", session);
  const toggle = await screen.findByRole("button", {
    name: /^コメント/,
    expanded: false,
  });
  await act(async () => toggle.click());
  await screen.findByRole("button", { name: "コメントする" });
}
const answer = (name: string) =>
  within(screen.getByRole("dialog")).getByRole("button", { name }).click();

test("名前と本文のタグを文字として示し、改行を残す", async () => {
  serveWork([
    comment("1", {
      authorName: "<b>名前</b>",
      body: "<img src=x onerror=alert(1)>\n2行目",
      versionDeleted: true,
    }),
  ]);
  await open();
  const name = await screen.findByText("<b>名前</b>");
  const body = screen.getByText(/onerror/);
  expect(body.textContent).toBe("<img src=x onerror=alert(1)>\n2行目");
  expect(body.className).toContain("whitespace-pre-wrap");
  expect(name.querySelector("b")).toBeNull();
  expect(document.querySelector("img")).toBeNull();
  screen.getByText("rev1（削除済み）");
});

test("51件を、続きを含めて重複なく古い順に並べる", async () => {
  serveWork(Array.from({ length: 51 }, (_, i) => comment(`${i}`)));
  await open();
  await waitFor(() => expect(rows()).toHaveLength(50));
  click("コメントとリアクションを閉じる");
  expect(
    screen.getByRole("button", { name: /開く（コメント 50件以上/ }).textContent,
  ).toBe("50+");
  await act(async () =>
    screen.getByRole("button", { expanded: false }).click(),
  );
  const panel = within(screen.getByRole("region", { name: "コメント" }));
  const list = panel.getByRole("list", { name: "コメントの一覧" });
  const more = panel.getByRole("button", { name: "続きを読み込む" });
  for (const name of ["利用規約", "プライバシーポリシー", "このDropを報告"]) {
    const link = panel.getByRole("link", { name });
    for (const element of [list, more]) {
      expect(element.compareDocumentPosition(link)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    }
  }
  click("続きを読み込む");
  await waitFor(() => expect(rows()).toHaveLength(51));
  click("コメントとリアクションを閉じる");
  expect(
    screen.getByRole("button", { name: /開く（コメント 51件(?!以上)/ })
      .textContent,
  ).toBe("51");
  await act(async () =>
    screen.getByRole("button", { expanded: false }).click(),
  );
  expect(rows().map(({ dataset }) => dataset.row)).toEqual(
    Array.from({ length: 51 }, (_, i) => `${i}`),
  );
  expect(screen.queryByRole("button", { name: /続きを/ })).toBeNull();
});

test("ゲストは名前を、ログイン中は本文だけを、表示中の版に送る", async () => {
  const server = serveWork();
  await open();
  await screen.findByText("コメントはまだありません。");
  click("コメントする");
  await screen.findByText("1〜30文字で入力してください");
  screen.getByText("1〜1000文字で入力してください");
  fill("名前", "ゲストB");
  fill("コメントの本文", "感想");
  click("コメントする");
  await screen.findByText("コメントを投稿しました");
  expect(rows()[0].textContent).toContain("感想");
  expect(value("コメントの本文")).toBe("");
  cleanup();
  await open();
  expect(value("名前")).toBe("ゲストB");
  cleanup();
  await open(alice);
  screen.getByRole("textbox", {
    name: "コメントの本文",
    description:
      /アリス として、rev2にコメントします。1000文字まで。投稿すると利用規約が適用されます。/,
  });
  expect(screen.queryByLabelText("名前")).toBeNull();
  fill("コメントの本文", "本文だけ");
  click("コメントする");
  await screen.findByText("コメントを投稿しました");
  expect(server.bodies).toEqual([
    { guestName: "ゲストB", body: "感想", versionNo: 2 },
    { body: "本文だけ", versionNo: 2 },
  ]);
});

test("名前を保存できなくても、投稿は成功する", async () => {
  serveWork();
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("禁止");
    },
    setItem: () => {
      throw new Error("禁止");
    },
  });
  await open();
  fill("名前", "ゲスト");
  fill("コメントの本文", "感想");
  click("コメントする");
  await screen.findByText("コメントを投稿しました");
});

test("失敗したら入力を残し、送信中に書き足した内容も消さない", async () => {
  const server = serveWork();
  await open();
  fill("名前", "ゲスト");
  fill("コメントの本文", "感想");
  server.intercept = (method) =>
    method === "POST"
      ? failure(429, "RATE_LIMITED", { "Retry-After": "42" })
      : undefined;
  click("コメントする");
  await screen.findByText(/42秒ほど待って/);
  server.intercept = (method) =>
    method === "POST" ? Promise.reject(new TypeError("raw")) : undefined;
  click("コメントする");
  await screen.findByText(/投稿できたか確認できませんでした/);
  expect([value("名前"), value("コメントの本文")]).toEqual(["ゲスト", "感想"]);

  let release = () => {};
  server.intercept = (method) =>
    method === "POST"
      ? new Promise((resolve) => {
          release = () => resolve(undefined as never);
        })
      : undefined;
  click("コメントする");
  await screen.findByRole("button", { name: "送信中" });
  await waitFor(() => expect(server.count("POST")).toBe(3));
  fill("コメントの本文", "感想の続き");
  await act(async () => release());
  await screen.findByText("コメントを投稿しました");
  expect(value("コメントの本文")).toBe("感想の続き");
  expect(server.comments).toHaveLength(1);
});

test("削除は確認してから送り、すでにないコメントは一覧から外す", async () => {
  const server = serveWork([
    comment("1", { canDelete: true }),
    comment("2", { canDelete: true, authorName: "ゲストB" }),
    comment("3"),
  ]);
  await open();
  await waitFor(() => expect(rows()).toHaveLength(3));
  expect(screen.getAllByRole("button", { name: /を削除する$/ })).toHaveLength(
    2,
  );
  click("ゲストAさんのコメントを削除する");
  answer("やめる");
  expect(server.count("DELETE")).toBe(0);
  click("ゲストAさんのコメントを削除する");
  answer("削除する");
  await screen.findByText("コメントを削除しました");
  expect(rows()).toHaveLength(2);
  expect(document.activeElement?.textContent).toBe("コメント");

  server.comments = [comment("3")];
  server.intercept = (method) =>
    method === "DELETE" ? failure(404, "NOT_FOUND") : undefined;
  click("ゲストBさんのコメントを削除する");
  answer("削除する");
  await screen.findByText("このコメントはすでに削除されています");
  await waitFor(() => expect(rows()).toHaveLength(1));
});

test("コメント欄から共有URLを添えて報告できる", async () => {
  serveWork();
  await open();
  const panel = within(screen.getByRole("region", { name: "コメント" }));
  await panel.findByText("コメントはまだありません。");
  panel.getByRole("textbox", {
    name: "コメントの本文",
    description:
      /rev2にコメントします。1000文字まで。投稿すると利用規約が適用されます。/,
  });
  const report = new URL(
    panel.getByRole<HTMLAnchorElement>("link", { name: "このDropを報告" }).href,
  );
  expect(report.protocol).toBe("mailto:");
  expect(report.pathname).toBe(contactEmail);
  expect(report.searchParams.get("subject")).toBe("Dropの報告");
  expect(report.searchParams.get("body")).toBe(`${location.origin}/w/s1`);

  for (const name of ["利用規約", "プライバシーポリシー"])
    expect(panel.getByRole("link", { name }).getAttribute("target")).toBe(
      "_blank",
    );
});
