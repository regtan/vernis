import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import local from "../apps/web/local.json" with { type: "json" };

test.use({ baseURL: local.vars.APP_ORIGIN });

for (const [path, heading] of [
  ["/", "作ったHTMLを、URLひとつで見てもらう"],
  ["/missing/page", "ページが見つかりません"],
]) {
  test(`${path} を375pxで表示でき、アクセシビリティとCSPの違反がない`, async ({
    page,
  }) => {
    const problems: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(message.text());
    });
    page.on("pageerror", (error) => problems.push(error.message));
    await page.setViewportSize({ width: 375, height: 700 });
    await page.goto(path);
    await expect(
      page.getByRole("heading", { level: 1, name: heading }),
    ).toBeVisible();
    // スタイルがCSPで遮断されると、既定の書体と余白に戻る
    await expect(page.locator("body")).toHaveCSS("margin", "0px");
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
    expect(problems).toEqual([]);
  });
}

test("キーボードだけで404からトップへ戻れる", async ({ page }) => {
  await page.goto("/missing");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "本文へ移動" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  const back = page.getByRole("link", { name: "トップへ戻る" });
  await expect(back).toBeFocused();
  await expect(back).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/");
});
