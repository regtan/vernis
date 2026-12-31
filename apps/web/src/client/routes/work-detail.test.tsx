// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { OwnedVersion, OwnedWorkDetail } from "@vernis/shared";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { alice, click, fill, showApp, work } from "../test-app";

beforeAll(() => {
  // jsdomは、dialogを開く操作に対応していない
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const version = (versionNo: number, deleted = false): OwnedVersion => ({
  versionNo,
  byteSize: 2048,
  createdAt: "2026-12-01T00:00:00.000Z",
  deleted,
});
const versions = (n: number) =>
  Array.from({ length: n }, (_, i) => version(i + 1));
const failure = (status: number, code: string) =>
  Response.json({ error: { code, message: "x" } }, { status });

/** 作品を1件持つサーバー。操作への応答はテストごとに決める */
function serve(
  initial: Partial<OwnedWorkDetail>,
  respond: (
    method: string,
    path: string,
    state: OwnedWorkDetail,
  ) => Response | Promise<Response> = () => failure(500, "INTERNAL_ERROR"),
) {
  const server = {
    work: { ...work(), versions: versions(1), ...initial } as
      | OwnedWorkDetail
      | undefined,
    sent: [] as string[],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, { method }: RequestInit) => {
      if (method !== "GET") {
        server.sent.push(`${method} ${path}`);
        return server.work
          ? respond(method as string, path, server.work)
          : failure(404, "NOT_FOUND");
      }
      if (path === "/api/v1/works")
        return Response.json({
          items: server.work ? [server.work] : [],
          nextCursor: null,
        });
      return server.work
        ? Response.json(server.work)
        : failure(404, "NOT_FOUND");
    }),
  );
  return server;
}
const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
const confirm = (name = "削除する") =>
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name }),
  );

test("有効な版が1件なら、版は削除できず作品の削除を案内する", async () => {
  serve({ versions: [version(1), version(2, true)] });
  showApp("/works/w1", alice);
  await screen.findByText(/最後のrevは削除できません/);
  screen.getByText("削除済み");
  expect(
    screen.queryByRole("button", { name: /^rev\d+を削除する$/ }),
  ).toBeNull();
  expect(button("revを追加する").disabled).toBe(false);
});

test("有効な版が20件なら、追加できず不要な版の削除を案内する", async () => {
  const deleted = [version(21, true), version(22, true)];
  serve({ versions: [...versions(20), ...deleted], latestVersionNo: 20 });
  showApp("/works/w1", alice);
  await screen.findByText(/不要なrevを削除してください/);
  expect(button("revを追加する").disabled).toBe(true);
  expect(
    screen.getAllByRole("button", { name: /^rev\d+を削除する$/ }),
  ).toHaveLength(20);
  screen.getByText(/機密情報を載せないでください/);
});

test("TC-07-02 保存したタイトルが、一覧にも反映される", async () => {
  serve({ title: "朝" }, (_, __, state) => {
    state.title = "夜";
    return Response.json(state);
  });
  const { router } = showApp("/works/w1", alice);
  await screen.findByLabelText("Dropのタイトル");
  fill("Dropのタイトル", "　");
  click("保存する");
  await screen.findByText("1〜100文字で入力してください");
  fill("Dropのタイトル", "夜");
  click("保存する");
  await screen.findByText("タイトルを保存しました。");
  button("「夜」のURLをコピーする");
  await act(() => router.navigate({ to: "/works" }));
  await screen.findByRole("link", { name: "夜" });
});

test("保存に失敗しても入力が残り、処理中は他の操作を止める", async () => {
  let reply: (response: Response) => void = () => {};
  serve(
    { versions: versions(2) },
    () =>
      new Promise((resolve) => {
        reply = resolve;
      }),
  );
  showApp("/works/w1", alice);
  await screen.findByLabelText("Dropのタイトル");
  fill("Dropのタイトル", "夜");
  click("保存する");
  await waitFor(() => expect(button("保存中").disabled).toBe(true));
  for (const name of ["rev1を削除する", "revを追加する", "Dropを削除する"])
    expect(button(name).disabled).toBe(true);
  await act(async () => reply(failure(500, "INTERNAL_ERROR")));
  await screen.findByRole("alert");
  await waitFor(() => expect(button("Dropを削除する").disabled).toBe(false));
  expect(screen.getByLabelText<HTMLInputElement>("Dropのタイトル").value).toBe(
    "夜",
  );
});

test("別の画面との競合は、一覧を取り直して理由を示す", async () => {
  const replies = [
    [404, "NOT_FOUND"],
    [409, "LAST_VERSION"],
  ] as const;
  let turn = 0;
  serve({ versions: versions(3), latestVersionNo: 3 }, (_, __, state) => {
    state.versions[turn].deleted = true;
    const [status, code] = replies[turn++];
    return failure(status, code);
  });
  showApp("/works/w1", alice);
  await screen.findByText("最新");
  click("rev1を削除する");
  confirm();
  await screen.findByText(/すでに削除されています。最新のrevはrev3です/);
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(button("rev3を削除する").disabled).toBe(false));
  click("rev3を削除する");
  confirm();
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain("最後のrev"),
  );
  // 理由に加えて、版の一覧の案内も変わる
  expect(await screen.findAllByText(/最後のrevは削除できません/)).toHaveLength(
    2,
  );
});

test("作品の削除は、取り消すと送らず、確定すると一覧から消える", async () => {
  const server = serve({}, () => {
    server.work = undefined;
    return new Response(null, { status: 204 });
  });
  const { router } = showApp("/works/w1", alice);
  await screen.findByRole("button", { name: "Dropを削除する" });
  click("Dropを削除する");
  expect(screen.getByRole("dialog").textContent).toContain("「星空」");
  confirm("やめる");
  expect(server.sent).toEqual([]);
  click("Dropを削除する");
  confirm();
  await screen.findByText("Dropはまだありません。");
  expect(router.state.location.pathname).toBe("/works");
  expect(server.sent).toEqual(["DELETE /api/v1/works/w1"]);
});

test("別の画面で作品が消えていたら、見つからないと示す", async () => {
  const server = serve({});
  showApp("/works/w1", alice);
  await screen.findByRole("button", { name: "Dropを削除する" });
  server.work = undefined;
  click("保存する");
  await screen.findByRole("heading", { name: "Dropが見つかりません" });
});

test("非公開の作品も管理でき、公開に戻す操作はない", async () => {
  serve({ hidden: true, versions: versions(2), latestVersionNo: 2 });
  showApp("/works/w1", alice);
  await screen.findByText(/運営者が非公開にしています/);
  for (const name of ["保存する", "rev2を削除する", "Dropを削除する"])
    expect(button(name).disabled).toBe(false);
  expect(screen.queryByRole("button", { name: /公開/ })).toBeNull();
});
