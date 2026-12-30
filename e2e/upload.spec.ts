import AxeBuilder from "@axe-core/playwright";
import { expect, heading, newAccount, signup, test } from "./fixtures/account";

const html = "<!doctype html><title>星空の下で</title><p>本文</p>";

test("TC-06-01 TC-06-02 選択でもドロップでも、投稿してURLをコピーできる", async ({
  page,
}) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await signup(page, newAccount());
  await expect(heading(page, "作品一覧")).toBeVisible();
  const urls: string[] = [];
  for (const way of ["choose", "drop"]) {
    await page.goto("/works/new");
    const input = page.getByLabel("HTMLファイル");
    if (way === "choose") {
      // 選択からコピーまで、キーボードだけで操作する
      await input.focus();
      const chooser = page.waitForEvent("filechooser");
      await page.keyboard.press("Enter");
      await (await chooser).setFiles({
        name: "sample.html",
        mimeType: "text/html",
        buffer: Buffer.from(html),
      });
    } else {
      const dataTransfer = await page.evaluateHandle((content) => {
        const transfer = new DataTransfer();
        transfer.items.add(new File([content], "sample.html"));
        return transfer;
      }, html);
      await page
        .getByText("ここにドロップしても選べます")
        .dispatchEvent("drop", { dataTransfer });
    }
    await expect(page.getByLabel("タイトル")).toHaveValue("星空の下で");
    await page.getByLabel("タイトル").press("Enter");
    await expect(
      page.getByRole("heading", { name: "「星空の下で」を投稿しました" }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page.getByText("URLをコピーしました")).toBeVisible();
    const url = await page.evaluate(() => navigator.clipboard.readText());
    expect(url).toMatch(/^http:\/\/localhost:\d+\/w\/[\w-]{27}$/);
    await expect(page.getByText(url)).toBeVisible();
    urls.push(url);
  }
  expect(new Set(urls).size).toBe(2);
});

test("アップロード画面は375pxに収まり、アクセシビリティの違反がない", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await signup(page, newAccount());
  await expect(heading(page, "作品一覧")).toBeVisible();
  await page.goto("/works/new");
  const check = async () => {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(axe.violations).toEqual([]);
    expect(axe.incomplete).toEqual([]);
  };
  const input = page.getByLabel("HTMLファイル");
  const file = (name: string, content: string) => ({
    name,
    mimeType: "text/html",
    buffer: Buffer.from(content),
  });
  await input.setInputFiles(file("a.html", "タグのない文章"));
  await expect(page.getByRole("alert")).toContainText("タグが見つかりません");
  await check();
  await input.setInputFiles(
    file(
      `${"long-name-".repeat(9)}.html`,
      `<title>${"長".repeat(100)}</title>`,
    ),
  );
  await page.getByRole("button", { name: "投稿する" }).click();
  await expect(page.getByText("を投稿しました")).toBeVisible();
  await check();
});
