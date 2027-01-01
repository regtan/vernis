import type { Locator, Page, Route } from "@playwright/test";
import { contactEmail } from "../apps/web/src/client/contact";
import {
  expect,
  heading,
  invitationCode,
  newAccount,
  PASSWORD,
  signup,
  test,
} from "./fixtures/account";
import { analyze, expectNoHorizontalScroll, inspect } from "./fixtures/inspect";
import {
  comments,
  openAsGuest,
  openFeedback,
  postComment,
  publish,
  react,
  versionHtml,
  workFrame,
} from "./fixtures/work";

test.use({ viewport: { width: 375, height: 700 } });

const visit = inspect;
const submit = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
const alert = (page: Page) => page.getByRole("main").getByRole("alert");

/** 応答を止めて読込中を、切断して通信失敗を再現する */
async function loadingAndFailure(
  page: Page,
  name: string,
  path: string,
  api: string,
  inputs?: string[],
) {
  const url = (target: URL) => target.pathname === api;
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const abort = async (route: Route) => {
    await held;
    await route.abort();
  };
  await page.route(url, abort);
  await page.goto(path);
  await expect(page.getByText("読み込み中")).toBeVisible();
  await visit(page, `${name}（読込中）`, inputs);
  release();
  await expect(alert(page)).toBeVisible();
  await visit(page, `${name}（通信失敗）`, inputs);
  await page.unroute(url, abort);
}
async function failOnce(page: Page, api: string, run: () => Promise<void>) {
  const url = (target: URL) => target.pathname === api;
  await page.route(url, (route) => route.abort());
  await run();
  await expect(alert(page)).toBeVisible();
  await page.unroute(url);
}

test("TC-18-03 TC-18-04 ログイン前の画面に、違反と日本語以外の案内がない", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await visit(page, "トップ");
  for (const [path, title] of [
    ["/terms", "利用規約"],
    ["/privacy", "プライバシーポリシー"],
  ] as const) {
    await page.goto(path);
    await expect(heading(page, title)).toBeVisible();
    await visit(page, title, [contactEmail]);
  }
  await page.goto("/missing");
  await expect(heading(page, "ページが見つかりません")).toBeVisible();
  await visit(page, "404");

  for (const [path, title, button, api, fill] of [
    [
      "/signup",
      "アカウント登録",
      "登録する",
      "/api/v1/signup",
      { 招待コード: "AAAAA", ID: "sample", 表示名: "名前" },
    ],
    [
      "/login",
      "ログイン",
      "ログイン",
      "/api/auth/sign-in/username",
      { ID: "sample" },
    ],
    [
      "/forgot-password",
      "パスワードの再設定",
      "リンクを送る",
      "/api/auth/request-password-reset",
      {},
    ],
    [
      "/reset-password#token=unknown",
      "新しいパスワードの設定",
      "変更する",
      "/api/auth/reset-password",
      {},
    ],
  ] as const) {
    await page.goto(path);
    await expect(heading(page, title)).toBeVisible();
    await visit(page, title);
    await submit(page, button);
    const invalid = page.locator('[aria-invalid="true"]');
    await expect(invalid.first()).toBeFocused();
    await visit(page, `${title}（入力エラー）`);
    for (const [label, value] of Object.entries(fill))
      await page.getByLabel(label, { exact: true }).fill(value);
    for (const [label, value] of [
      ["メールアドレス", "sample@example.com"],
      ["パスワード", PASSWORD],
      ["新しいパスワード", PASSWORD],
    ]) {
      const field = page.getByLabel(label, { exact: true });
      if (await field.isVisible()) await field.fill(value);
    }
    await failOnce(page, api, () => submit(page, button));
    await visit(page, `${title}（通信失敗）`);
    await submit(page, button);
    if (path === "/signup")
      await expect(page.getByText(/この招待コードは使えません/)).toBeVisible();
    else if (path === "/login")
      await expect(page.getByText(/IDまたはパスワードが違い/)).toBeVisible();
    else if (path === "/forgot-password")
      await expect(page.getByText(/申請を受け付けました/)).toBeVisible();
    else await expect(page.getByText(/このリンクは使えません/)).toBeVisible();
    await visit(page, `${title}（結果）`);
  }
});

test("TC-18-03 TC-18-04 投稿者の画面に、違反と日本語以外の案内がない", async ({
  page,
}) => {
  test.slow();
  const account = newAccount();
  const known = [account.email, account.username];
  await signup(page, account);
  await expect(page.getByText("Dropはまだありません。")).toBeVisible();
  await visit(page, "作品一覧（空）");
  await loadingAndFailure(page, "作品一覧", "/works", "/api/v1/works");

  await page.goto("/works/new");
  await expect(heading(page, "New Drop")).toBeVisible();
  await visit(page, "投稿");
  await submit(page, "Dropする");
  await expect(page.getByText("HTMLファイルを選んでください")).toBeVisible();
  await visit(page, "投稿（入力エラー）");
  const file = {
    name: "sample.html",
    mimeType: "text/html",
    buffer: Buffer.from(versionHtml(1)),
  };
  await page.getByLabel("HTMLファイル").setInputFiles(file);
  await expect(page.getByLabel("タイトル")).toHaveValue("朝の空");
  await failOnce(page, "/api/v1/works", () => submit(page, "Dropする"));
  await visit(page, "投稿（通信失敗）", ["sample.html"]);
  await submit(page, "Dropする");
  await expect(page.getByText("「朝の空」を投稿しました")).toBeVisible();
  await visit(page, "投稿（完了）");

  await page.goto("/works");
  await page.getByRole("link", { name: "朝の空" }).click();
  await expect(heading(page, "Edit Drop")).toBeVisible();
  await visit(page, "作品の管理");
  await page.getByLabel("Dropのタイトル").fill("");
  await submit(page, "保存する");
  await submit(page, "revを追加する");
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(2);
  await visit(page, "作品の管理（入力エラー）");
  await submit(page, "Dropを削除する");
  await expect(page.getByRole("dialog")).toBeVisible();
  await visit(page, "作品の管理（削除の確認）");
  await submit(page, "やめる");
  const path = new URL(page.url()).pathname;
  await loadingAndFailure(page, "作品の管理", path, `/api/v1${path}`);
  await page.goto("/works/unknown");
  await expect(heading(page, "Dropが見つかりません")).toBeVisible();
  await visit(page, "作品の管理（404）");

  await page.goto("/invitations");
  await expect(page.getByText("発行したコードはありません。")).toBeVisible();
  await visit(page, "招待コード（空）");
  await submit(page, "招待コードを発行する");
  const issued = page.getByLabel("発行した招待コード");
  await expect(issued).toBeVisible();
  const [code] =
    (await issued.innerText()).match(/[0-9A-Z]{5}(-[0-9A-Z]{5}){3}/) ?? [];
  if (!code) throw new Error("招待コードが見つかりません");
  await visit(page, "招待コード（発行直後）", [code, code.slice(-4)]);
  await page.getByRole("button", { name: /を取り消す$/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await visit(page, "招待コード（取り消しの確認）", [code, code.slice(-4)]);
  await submit(page, "やめる");
  await loadingAndFailure(
    page,
    "招待コード",
    "/invitations",
    "/api/v1/invitations",
  );

  await page.goto("/settings");
  await expect(heading(page, "設定")).toBeVisible();
  await visit(page, "設定", known);
  await submit(page, "メールアドレスを変更する");
  await submit(page, "パスワードを変更する");
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(4);
  await visit(page, "設定（入力エラー）", known);
  await page
    .getByLabel("現在のパスワード（パスワード変更用）")
    .fill("wrong-password");
  await page.getByLabel("新しいパスワード").fill(PASSWORD);
  await failOnce(page, "/api/auth/change-password", () =>
    submit(page, "パスワードを変更する"),
  );
  await visit(page, "設定（通信失敗）", known);
});

test("TC-18-01 TC-18-04 共有ページを幅375pxで見て、反応を残せる", async ({
  page: owner,
  newContext,
}) => {
  const work = await publish(owner, versionHtml(1), versionHtml(2));
  const guest = await openAsGuest(newContext, work.url);
  await guest.setViewportSize({ width: 375, height: 700 });
  await expect(workFrame(guest).getByText("版の目印2。")).toBeVisible();
  await openFeedback(guest);
  await expect(guest.getByText("コメントはまだありません。")).toBeVisible();
  const known = [
    await guest
      .locator("header p[title]")
      .evaluate((element) => element.getAttribute("title") ?? ""),
  ];
  await visit(guest, "共有（空）", known);
  await submit(guest, "コメントする");
  await expect(guest.locator('[aria-invalid="true"]').first()).toBeFocused();
  await visit(guest, "共有（入力エラー）", known);
  await postComment(guest, "長い感想。".repeat(40) + "a".repeat(200), "ゲスト");
  await react(guest, "いいね", 0);
  await visit(guest, "共有", [...known, "a".repeat(200)]);
  await guest.getByRole("combobox", { name: "rev" }).selectOption("1");
  await expect(guest.getByText(/過去のrev1/)).toBeVisible();
  await visit(guest, "共有（過去の版）", [...known, "a".repeat(200)]);
  await comments(guest).getByRole("button").click();
  await expect(guest.getByRole("dialog")).toBeVisible();
  await visit(guest, "共有（コメントの削除の確認）", [
    ...known,
    "a".repeat(200),
  ]);
  await submit(guest, "やめる");
  await guest.getByLabel("コメントの本文").fill("書きかけ");
  const { pathname } = new URL(work.url);
  const api = `/api/v1/shared/${pathname.split("/").at(-1)}`;
  await guest.route(`**${api}/comments`, (route) => route.abort());
  await submit(guest, "コメントする");
  await expect(guest.getByText(/投稿できたか確認できません/)).toBeVisible();
  await expect(guest.getByLabel("コメントの本文")).toHaveValue("書きかけ");
  await visit(guest, "共有（通信失敗）", [...known, "a".repeat(200)]);
  await guest.unroute(`**${api}/comments`);
  await loadingAndFailure(guest, "共有", pathname, api, known);
  await guest.goto("/w/unknown");
  await expect(heading(guest, "Dropを表示できません")).toBeVisible();
  await visit(guest, "共有（404）");
});

/** Tabだけで移動し、目に見えるフォーカスがあることを確かめる */
async function tabTo(page: Page, target: Locator, key = "Tab") {
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press(key);
    const visible = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return true;
      if (element.tagName === "IFRAME") return true;
      const { outlineStyle, outlineWidth } = getComputedStyle(
        element.matches("input[type=file]")
          ? (element.closest("label") ?? element)
          : element,
      );
      return outlineStyle !== "none" && Number.parseFloat(outlineWidth) >= 2;
    });
    expect(
      visible,
      await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 90)),
    ).toBe(true);
    if (await target.evaluate((e) => e === document.activeElement)) return;
  }
  throw new Error(`キーボードで到達できません: ${target}`);
}

test("TC-18-04 キーボードだけで、登録、投稿、管理、閲覧、反応ができる", async ({
  page,
}) => {
  test.slow();
  const account = newAccount();
  const code = await invitationCode(page);
  const type = async (label: string, value: string) => {
    await tabTo(page, page.getByLabel(label, { exact: true }));
    await page.keyboard.type(value);
  };
  const press = async (name: string | RegExp, role: "button" | "link") => {
    await tabTo(page, page.getByRole(role, { name, exact: true }));
    await page.keyboard.press("Enter");
  };
  await page.goto("/signup");
  await expect(heading(page, "アカウント登録")).toBeVisible();
  await type("招待コード", code);
  await type("ID", account.username);
  await type("パスワード", account.password);
  await type("表示名", account.displayName);
  await type("メールアドレス", account.email);
  await page.keyboard.press("Enter");
  await expect(heading(page, "Drops")).toBeVisible();
  // 画面が変わると、フォーカスは本文の先頭へ移る
  await expect(page.getByRole("main")).toBeFocused();

  await press("New Drop", "link");
  await expect(heading(page, "New Drop")).toBeVisible();
  await tabTo(page, page.getByLabel("HTMLファイル"));
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Space");
  await (await chooser).setFiles({
    name: "sample.html",
    mimeType: "text/html",
    buffer: Buffer.from(versionHtml(1, "<button>作品のボタン</button>")),
  });
  await expect(page.getByLabel("タイトル")).toHaveValue("朝の空");
  await press("Dropする", "button");
  await expect(page.getByText("「朝の空」を投稿しました")).toBeVisible();
  const url = await page
    .getByText(/^http:\/\/localhost:\d+\/w\/[\w-]{27}$/)
    .innerText();

  await press("Edit Drop", "link");
  await expect(heading(page, "Edit Drop")).toBeVisible();
  await tabTo(page, page.getByLabel("Dropのタイトル"));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("と夜");
  await page.keyboard.press("Enter");
  await expect(page.getByText("タイトルを保存しました。")).toBeVisible();
  const remove = page.getByRole("button", { name: "Dropを削除する" });
  await tabTo(page, remove);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(remove).toBeFocused();
  await tabTo(page, page.getByLabel("Dropのタイトル"), "Shift+Tab");

  await page.goto(url);
  await expect(heading(page, "朝の空と夜")).toBeVisible();
  const frame = page.frameLocator("iframe");
  await expect(frame.getByText("版の目印1。")).toBeVisible();
  // 作品の中に入っても、閉じ込められずに反応まで進める
  const toggle = page.locator('button[aria-controls="feedback-panel"]');
  await tabTo(page, toggle);
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "コメントとリアクションを閉じる" }),
  ).toBeFocused();
  const like = page.getByRole("button", { name: /^いいね / });
  await expect(like).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(like).toBeFocused();
  await page.keyboard.press("Space");
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await type("コメントの本文", "キーボードからの感想");
  await press("コメントする", "button");
  await expect(comments(page)).toContainText("キーボードからの感想");
});

test("キーボードでメニューを開き、狭い画面でも各項目に進める", async ({
  page,
}) => {
  await signup(page, newAccount());
  await expect(heading(page, "Drops")).toBeVisible();
  await page.goto("/works");
  const toggle = page.getByRole("button", { name: "メニュー" });
  await expect(toggle).toBeVisible();
  await tabTo(page, toggle);
  await page.keyboard.press("Enter");
  const panel = page.getByRole("navigation", { name: "メニュー" });
  await expect(panel).toBeVisible();
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 700 });
    await expectNoHorizontalScroll(page);
    expect((await analyze(page)).violations).toEqual([]);
    await expect(panel).toBeVisible();
  }
  for (const name of ["Drops", "招待", "設定"]) {
    await page.keyboard.press("Tab");
    await expect(panel.getByRole("link", { name })).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(panel.getByRole("button", { name: "ログアウト" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(panel).toBeHidden();
});
