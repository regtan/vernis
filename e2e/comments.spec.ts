import { expect, test } from "./fixtures/account";
import { analyze, expectNoHorizontalScroll } from "./fixtures/inspect";
import {
  comments,
  openAsGuest,
  openFeedback,
  postComment,
  publish,
  versionHtml,
} from "./fixtures/work";

test("TC-12-01 TC-12-03 TC-12-04 TC-13-02 ゲストが投稿し、自分のコメントを削除できる", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1));
  const guest = await openAsGuest(newContext, work.url);
  await openFeedback(guest);
  await expect(guest.getByText("コメントはまだありません。")).toBeVisible();
  expect(await guest.context().cookies()).toEqual([]);
  await postComment(guest, "1行目\n2行目", "ゲストA");
  await postComment(guest, "次の\n感想");
  await guest.reload();
  await openFeedback(guest);
  await expect(comments(guest)).toHaveCount(2);
  await expect(guest.getByLabel("名前", { exact: true })).toHaveValue(
    "ゲストA",
  );
  const bodies = await comments(guest).locator(":scope > p").all();
  expect(await Promise.all(bodies.map((body) => body.innerText()))).toEqual([
    "1行目\n2行目",
    "次の\n感想",
  ]);
  await expect(comments(guest).first()).toContainText("ゲストA");
  await expect(guest.getByRole("button", { name: /返信/ })).toHaveCount(0);

  const other = await openAsGuest(newContext, work.url);
  await openFeedback(other);
  await expect(comments(other)).toHaveCount(2);
  await expect(
    comments(other).getByRole("button", { name: /削除する/ }),
  ).toHaveCount(0);

  const open = comments(guest)
    .first()
    .getByRole("button", { name: /削除する/ });
  await open.click();
  await guest.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await open.click();
  await guest
    .getByRole("dialog")
    .getByRole("button", { name: "削除する" })
    .click();
  await expect(guest.getByText("コメントを削除しました")).toBeVisible();
  await guest.reload();
  await openFeedback(guest);
  await expect(comments(guest)).toHaveCount(1);
  await expect(comments(guest)).toContainText("次の");
});

test("TC-12-02 TC-13-01 投稿者は表示名で投稿し、他人のコメントも削除できる", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1));
  const guest = await openAsGuest(newContext, work.url);
  await openFeedback(guest);
  await postComment(guest, "ゲストの感想", "ゲストA");
  await page.goto(work.url);
  await openFeedback(page);
  await expect(page.getByLabel("名前", { exact: true })).toHaveCount(0);
  await postComment(page, "投稿者の返事");
  await expect(comments(page)).toHaveCount(2);
  await expect(comments(page).nth(1)).toContainText(
    /^u[\w-]+さんrev1、.*投稿者の返事$/,
  );
  await comments(page)
    .first()
    .getByRole("button", { name: "ゲストAさんのコメントを削除する" })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "削除する" })
    .click();
  await expect(comments(page)).toHaveCount(1);
  await guest.reload();
  await openFeedback(guest);
  await expect(comments(guest)).toHaveCount(1);
  await expect(comments(guest)).toContainText("投稿者の返事");
});

test("TC-10-01 版を追加、削除しても、コメントは元の版番号で残る", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1));
  const guest = await openAsGuest(newContext, work.url);
  await openFeedback(guest);
  await postComment(guest, "v1への感想", "ゲストA");
  await work.addVersion(versionHtml(2));
  await guest.reload();
  await openFeedback(guest);
  await expect(comments(guest)).toContainText("rev1、");
  await postComment(guest, "v2への感想");
  await work.addVersion(versionHtml(3));
  await work.deleteVersion(2);
  await guest.reload();
  await openFeedback(guest);
  await expect(comments(guest).nth(1)).toContainText("rev2（削除済み）");
  await expect(guest.getByRole("combobox", { name: "rev" })).toHaveText(
    "rev3（最新）rev1",
  );
});

test("TC-19-E03 通信が切れても入力が残り、復旧後にそのまま送れる", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1));
  const guest = await openAsGuest(newContext, work.url);
  await openFeedback(guest);
  await expect(guest.getByText("コメントはまだありません。")).toBeVisible();
  await guest.getByLabel("名前", { exact: true }).fill("ゲストA");
  await guest.getByLabel("コメントの本文").fill("感想");
  await guest.context().setOffline(true);
  const submit = guest.getByRole("button", { name: "コメントする" });
  await submit.click();
  await expect(guest.getByText(/投稿できたか確認できません/)).toBeVisible();
  await guest.context().setOffline(false);
  await expect(guest.getByLabel("コメントの本文")).toHaveValue("感想");
  await submit.click();
  await expect(guest.getByText("コメントを投稿しました")).toBeVisible();
  await expect(comments(guest)).toHaveCount(1);
});

test("作品ページは375pxに収まり、アクセシビリティの違反がない", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1), versionHtml(2));
  const guest = await openAsGuest(newContext, work.url);
  await openFeedback(guest);
  await guest.setViewportSize({ width: 375, height: 700 });
  await postComment(guest, "長".repeat(300), "a".repeat(30));
  await guest.getByRole("combobox", { name: "rev" }).selectOption("1");
  await expect(guest.getByText("過去のrev1")).toBeVisible();
  await expectNoHorizontalScroll(guest);
  const axe = await analyze(guest, "iframe");
  expect(axe.violations).toEqual([]);
  expect(axe.incomplete).toEqual([]);
});

test("TC-11-01 コメント入力の上端と一覧の幅を保ち、改行で本文欄が伸びる", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1));
  const guest = await openAsGuest(newContext, work.url);
  const author = "名".repeat(30);
  await postComment(guest, "最初の感想", author);
  const panel = guest.locator("[data-scroll-region]");
  const list = guest.getByRole("list", { name: "コメントの一覧" });
  await expect(list).toBeVisible();
  const name = guest.getByLabel("名前", { exact: true });
  const body = guest.getByLabel("コメントの本文");
  const button = guest.getByRole("button", { name: "コメントする" });
  for (const width of [1280, 375, 320]) {
    await guest.setViewportSize({ width, height: 800 });
    await body.fill("");
    const [n, b, s] = await Promise.all(
      [name, body, button].map((locator) =>
        locator.evaluate(
          (el) => el.getBoundingClientRect().toJSON() as DOMRect,
        ),
      ),
    );
    expect(b.y).toBe(s.y);
    expect(b.right).toBeLessThanOrEqual(s.x);
    expect(b.height).toBeCloseTo(44, 0);
    if (width === 1280) {
      expect(n.y).toBe(b.y);
      expect(n.right).toBeLessThanOrEqual(b.x);
      const inner = await panel.evaluate((el) => {
        const style = getComputedStyle(el);
        return (
          el.clientWidth -
          parseFloat(style.paddingLeft) -
          parseFloat(style.paddingRight)
        );
      });
      expect(await list.evaluate((el) => el.clientWidth)).toBe(inner);
    } else {
      expect(n.bottom).toBeLessThanOrEqual(b.y);
    }
    await body.fill("一行目");
    await body.press("Enter");
    await body.pressSequentially("2");
    await expect(body).toHaveValue("一行目\n2");
    await expect(comments(guest)).toHaveCount(1);
    expect(await body.evaluate((el) => el.clientHeight)).toBeGreaterThan(
      b.height,
    );
    const row = comments(guest).first();
    const remove = row.getByRole("button", { name: /削除する/ });
    await expect(remove).toBeVisible();
    const rect = await remove.evaluate(
      (el) => el.getBoundingClientRect().toJSON() as DOMRect,
    );
    expect(rect.height).toBeGreaterThanOrEqual(44);
    expect(rect.right).toBeCloseTo(
      await row.evaluate((el) => el.getBoundingClientRect().right),
      0,
    );
    if (width <= 375)
      expect(rect.top).toBeGreaterThanOrEqual(
        await row
          .getByText(author, { exact: true })
          .evaluate((el) => el.getBoundingClientRect().bottom),
      );
    await body.fill(`${"行\n".repeat(4)}行`);
    const five = await body.evaluate((el) => {
      const css = getComputedStyle(el);
      return {
        height: el.clientHeight,
        expected:
          5 * parseFloat(css.lineHeight) +
          parseFloat(css.paddingTop) +
          parseFloat(css.paddingBottom),
      };
    });
    expect(five.height).toBeCloseTo(five.expected, 0);
    await body.fill("行\n".repeat(8));
    expect(await body.evaluate((el) => el.clientHeight)).toBe(five.height);
    await expect(body).toHaveCSS("overflow-y", "auto");
    expect(
      await body.evaluate((el) => {
        el.scrollTop = 0;
        el.scrollTop = el.scrollHeight;
        return el.scrollTop;
      }),
    ).toBeGreaterThan(0);
    expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(
      true,
    );
    expect(await body.evaluate((el) => el.getBoundingClientRect().top)).toBe(
      await button.evaluate((el) => el.getBoundingClientRect().top),
    );
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    await expectNoHorizontalScroll(guest);
  }
});

test("TC-11-01 field-sizing の対応時だけ手動の縦拡張を無効にする", async ({
  page,
}) => {
  const work = await publish(page, versionHtml(1));
  await page.goto(work.url);
  await openFeedback(page);
  const body = page.getByLabel("コメントの本文");
  await expect(body).toHaveCSS("resize", "none");
  // このページ内だけ対応時の規則を外し、非対応ブラウザに残る指定を調べる。
  await page.evaluate(() => {
    for (const sheet of document.styleSheets) {
      for (const rule of Array.from(sheet.cssRules)) {
        if (
          rule instanceof CSSSupportsRule &&
          rule.conditionText === "(field-sizing: content)"
        ) {
          while (rule.cssRules.length) rule.deleteRule(0);
        }
      }
    }
  });
  await expect(body).toHaveCSS("resize", "vertical");
});
