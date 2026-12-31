// @vitest-environment jsdom

import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { click, fill, showApp } from "../test-app";
import { failure, serveWork } from "../test-shared";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
async function openPanel() {
  showApp("/w/s1", null);
  const opener = await screen.findByRole("button", { expanded: false });
  await act(async () => opener.click());
}
const button = (label: string) =>
  screen.getByRole<HTMLButtonElement>("button", {
    name: new RegExp(`^${label} \\d+件$`),
  });
const state = (label: string) => [
  button(label).textContent?.replace(/\D/g, ""),
  button(label).getAttribute("aria-pressed"),
];
const press = (label: string) => act(async () => button(label).click());
/** 変更への応答を、テストから1件ずつ返す */
function hold(server: ReturnType<typeof serveWork>) {
  const waiting: ((reply?: Response) => void)[] = [];
  server.intercept = (method) =>
    method === "PUT" || method === "DELETE"
      ? new Promise((resolve) => {
          waiting.push((reply) => resolve(reply as Response));
        })
      : undefined;
  return async (reply?: Response) => {
    await waitFor(() => expect(waiting.length).toBeGreaterThan(0));
    await act(async () => waiting.shift()?.(reply));
  };
}

test("応答を待たずに表示を変え、確定した件数に合わせる", async () => {
  const server = serveWork();
  await openPanel();
  await screen.findByRole("button", { name: "いいね 2件" });
  const reply = hold(server);
  await press("いいね");
  expect(state("いいね")).toEqual(["3", "true"]);
  // 他の人が先に付けていた分も、応答で反映される
  server.reactions = server.reactions.map((item) => ({ ...item, count: 5 }));
  await reply();
  await waitFor(() => expect(state("いいね")).toEqual(["6", "true"]));
  expect(state("笑った")).toEqual(["5", "false"]);
});

test("2回押し、付与の後の取り消しだけが失敗したら、付与した状態に戻る", async () => {
  const server = serveWork();
  await openPanel();
  await screen.findByRole("button", { name: "いいね 2件" });
  const reply = hold(server);
  await press("いいね");
  await press("いいね");
  expect(state("いいね")).toEqual(["2", "false"]);
  await reply();
  expect(state("いいね")).toEqual(["2", "false"]);
  await reply(failure(500, "INTERNAL_ERROR"));
  await screen.findByRole("alert");
  expect(state("いいね")).toEqual(["3", "true"]);
  expect(server.calls.filter((call) => /^(PUT|DELETE)/.test(call))).toEqual([
    "PUT /reactions/like",
    "DELETE /reactions/like",
  ]);
  expect(server.reactions[0]).toMatchObject({ count: 3, reacted: true });
});

test("連打しても1件ずつ送り、最後の状態に落ち着く", async () => {
  const server = serveWork();
  await openPanel();
  await screen.findByRole("button", { name: "いいね 2件" });
  const reply = hold(server);
  for (let i = 0; i < 5; i++) await press("いいね");
  await press("すごい");
  await waitFor(() => expect(server.count("PUT")).toBe(1));
  await reply();
  await reply();
  await waitFor(() => expect(server.count("GET /reactions")).toBe(2));
  expect(server.calls.filter((call) => /^(PUT|DELETE)/.test(call))).toEqual([
    "PUT /reactions/like",
    "PUT /reactions/fire",
  ]);
  expect(state("いいね")).toEqual(["3", "true"]);
  expect(state("すごい")).toEqual(["3", "true"]);
});

test("応答が届かなければ、件数を取り直して確かめる", async () => {
  const server = serveWork();
  await openPanel();
  await screen.findByRole("button", { name: "いいね 2件" });
  server.intercept = (method) => {
    if (method !== "PUT") return undefined;
    // サーバーには届いていたが、応答だけが失われた
    server.reactions = server.reactions.map((item) =>
      item.key === "like" ? { ...item, count: 3, reacted: true } : item,
    );
    return Promise.reject(new TypeError("raw"));
  };
  await press("いいね");
  await screen.findByRole("alert");
  expect(state("いいね")).toEqual(["3", "true"]);
});

test("最初のコメントとリアクションを、重ねて送らない", async () => {
  const server = serveWork();
  await openPanel();
  await screen.findByRole("button", { name: "いいね 2件" });
  let release = () => {};
  server.intercept = (method) =>
    method === "POST"
      ? new Promise((resolve) => {
          release = () => resolve(undefined as never);
        })
      : undefined;
  fill("名前", "ゲスト");
  fill("コメントの本文", "感想");
  click("コメントする");
  await waitFor(() => expect(server.count("POST")).toBe(1));
  await press("いいね");
  expect(state("いいね")).toEqual(["3", "true"]);
  expect(server.count("PUT")).toBe(0);
  await act(async () => release());
  await waitFor(() => expect(server.count("PUT")).toBe(1));
});

test("取得できるまで件数を示さず、失敗したら再試行できる", async () => {
  const server = serveWork();
  server.intercept = (_, path) =>
    path === "/reactions" ? failure(500, "INTERNAL_ERROR") : undefined;
  showApp("/w/s1", null);
  const opener = await screen.findByRole("button", {
    name: "コメントとリアクションを開く",
  });
  expect(opener.textContent).toBe("");
  await act(async () => opener.click());
  const alert = await screen.findByRole("alert");
  expect(alert.closest("#feedback-panel")).not.toBeNull();
  expect(screen.queryByRole("button", { name: /いいね/ })).toBeNull();
  server.intercept = undefined;
  click("再試行");
  await screen.findByRole("button", { name: "いいね 2件" });
});

test("PUTの応答が失われても送信中の取り消しを反映する", async () => {
  const server = serveWork();
  await openPanel();
  await screen.findByRole("button", { name: "いいね 2件" });
  const reply = hold(server);
  await press("いいね");
  await waitFor(() => expect(server.count("PUT")).toBe(1));
  await press("いいね");
  server.reactions = server.reactions.map((item) =>
    item.key === "like" ? { ...item, reacted: true, count: 3 } : item,
  );
  await reply(new Response("応答なし"));
  await waitFor(() => expect(server.count("DELETE /reactions/like")).toBe(1));
  await reply();
  await waitFor(() => expect(state("いいね")).toEqual(["2", "false"]));
});
