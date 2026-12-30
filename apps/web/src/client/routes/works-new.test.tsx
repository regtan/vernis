// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import type { OwnedWorkDetail } from "@vernis/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { alice, click, fill, showApp } from "../test-app";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const work: OwnedWorkDetail = {
  id: "w1",
  shareUrl: "http://localhost:5173/w/share",
  title: "星空",
  latestVersionNo: 1,
  commentCount: 0,
  reactionCount: 0,
  hidden: false,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  versions: [
    {
      versionNo: 1,
      byteSize: 10,
      createdAt: "2026-12-01T00:00:00.000Z",
      deleted: false,
    },
  ],
};
function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
/** 読み込みの完了を、テストから操作できるファイル */
function html(content: string, name = "a.html") {
  const bytes = new TextEncoder().encode(content);
  const { promise, resolve } = deferred<ArrayBuffer>();
  const file = new File([bytes], name);
  Object.defineProperty(file, "arrayBuffer", { value: () => promise });
  return { file, finish: () => act(async () => resolve(bytes.buffer)) };
}
const input = () => screen.findByLabelText<HTMLInputElement>(/HTMLファイル/);
const choose = async (...files: File[]) =>
  fireEvent.change(await input(), { target: { files } });
const title = () => screen.getByLabelText<HTMLInputElement>("タイトル").value;
async function chooseHtml(content: string, name?: string) {
  const { file, finish } = html(content, name);
  await choose(file);
  await finish();
}

test("TC-06-04 未選択でも、制約と機密情報の注意が見える", async () => {
  showApp("/works/new", alice);
  await screen.findByText(/localStorageやCookieを使うHTML/);
  screen.getByText(/機密情報を載せないでください/);
  click("投稿する");
  await screen.findByText("HTMLファイルを選んでください");
  screen.getByText(/機密情報を載せないでください/);
});

test("先に選んだファイルの読み込みが後から終わっても、反映しない", async () => {
  showApp("/works/new", alice);
  const first = html("<title>1つ目</title>", "1.html");
  const second = html("<title>2つ目</title>", "2.html");
  await choose(first.file);
  await choose(second.file);
  await second.finish();
  await first.finish();
  expect(title()).toBe("2つ目");
  screen.getByText(/選択中: 2\.html/);
});

test("自分で書き換えたタイトルは、選び直しても残す", async () => {
  showApp("/works/new", alice);
  await chooseHtml("<title>候補1</title>");
  await chooseHtml("<title>候補2</title>");
  expect(title()).toBe("候補2");
  fill("タイトル", "自分の題名");
  await chooseHtml("<title>候補3</title>");
  expect(title()).toBe("自分の題名");
});

test("誤ったファイルの理由を示し、直したら消える", async () => {
  showApp("/works/new", alice);
  for (const [files, reason] of [
    [[new File([], "a.html")], /中身が空/],
    [[new File(["a"], "a.png")], /拡張子が/],
    [[new File(["a"], "a.html"), new File(["b"], "b.html")], /1つだけ/],
  ] as const) {
    await choose(...files);
    expect((await screen.findByRole("alert")).textContent).toMatch(reason);
  }
  expect((await input()).getAttribute("aria-invalid")).toBe("true");
  await chooseHtml("<p>");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(title()).toBe("a.html");
});

test("送信中は変更も再送もできず、失敗しても入力が残る", async () => {
  const first = deferred<Response>();
  const fetch = vi
    .fn()
    .mockReturnValueOnce(first.promise)
    .mockRejectedValueOnce(new TypeError("raw"))
    .mockResolvedValueOnce(Response.json(work, { status: 201 }));
  vi.stubGlobal("fetch", fetch);
  showApp("/works/new", alice);
  await chooseHtml("<title>星空</title>");
  click("投稿する");
  const sending = await screen.findByRole<HTMLButtonElement>("button", {
    name: "送信中",
  });
  expect(sending.disabled).toBe(true);
  expect((await input()).disabled).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
  const body = fetch.mock.calls[0][1].body as FormData;
  expect(body.get("title")).toBe("星空");
  expect((body.get("file") as File).name).toBe("a.html");

  await act(async () =>
    first.resolve(
      Response.json(
        { error: { code: "FILE_NOT_HTML", message: "x" } },
        { status: 400 },
      ),
    ),
  );
  await screen.findByText(/HTMLファイルとして読み取れません/);
  expect(title()).toBe("星空");
  click("投稿する");
  await screen.findByText(/投稿できたか確認できませんでした/);
  expect(title()).toBe("星空");
  click("投稿する");
  const done = await screen.findByRole("heading", { level: 2 });
  expect(done.textContent).toBe("「星空」を投稿しました");
  expect(document.activeElement).toBe(done);
  screen.getByText(work.shareUrl);
});

test("コピーに失敗したら、URLを選択した状態で見せる", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(work, { status: 201 })),
  );
  showApp("/works/new", alice);
  await chooseHtml("<title>星空</title>");
  click("投稿する");
  await screen.findByText(work.shareUrl);
  click("「星空」のURLをコピーする");
  await screen.findByText(/コピーできませんでした/);
  expect(window.getSelection()?.toString()).toBe(work.shareUrl);
});
