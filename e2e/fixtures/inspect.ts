import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect } from "./account";

const overflows = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

export async function expectNoHorizontalScroll(
  page: Page,
  name = new URL(page.url()).pathname,
) {
  expect(
    await overflows(page),
    `${name}: 幅${page.viewportSize()?.width}px`,
  ).toBe(false);
}

/** 日本語を含まない、英字の表示を集める。利用者の入力とURLは除く */
const foreignTexts = (page: Page, inputs: string[]) =>
  page.evaluate((known) => {
    const found = new Set<string>();
    const check = (text: string | null | undefined) => {
      let rest = text?.trim() ?? "";
      for (const value of known) rest = rest.replaceAll(value, "");
      if (
        /[A-Za-z]{2,}/.test(rest) &&
        !/[ぁ-んァ-ヶ一-龠]/.test(rest) &&
        !/^https?:\/\//.test(rest)
      )
        found.add(rest);
    };
    for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
      if (element.closest("script, style")) continue;
      for (const name of ["aria-label", "placeholder", "title", "alt"])
        check(element.getAttribute(name));
      if (element.checkVisibility())
        for (const node of element.childNodes)
          if (node.nodeType === Node.TEXT_NODE) check(node.textContent);
    }
    return [...found];
  }, inputs);

/** スクロール領域の端で切れた文字は色を判定できないため、縦に長い画面で全体を見せて調べる */
export async function analyze(page: Page, exclude?: string) {
  const size = page.viewportSize();
  if (size) await page.setViewportSize({ width: size.width, height: 2400 });
  const builder = new AxeBuilder({ page }).withTags([
    "wcag2a",
    "wcag2aa",
    "wcag21a",
    "wcag21aa",
  ]);
  const axe = await (exclude ? builder.exclude(exclude) : builder).analyze();
  if (size) await page.setViewportSize(size);
  return axe;
}

/** 1つの画面の、1つの状態を検査する */
export async function inspect(page: Page, name: string, inputs: string[] = []) {
  const axe = await analyze(page);
  expect(
    axe.violations.map(({ id, nodes }) => [id, nodes.map((n) => n.html)]),
    `${name}: 自動検査`,
  ).toEqual([]);
  expect(
    await foreignTexts(page, [
      "Vernis",
      "ID",
      "Drops",
      "rev",
      "New Drop",
      "Edit Drop",
      ...inputs,
    ]),
    name,
  ).toEqual([]);
  expect(await page.title(), `${name}: 題名`).toMatch(/Vernis$/);
  const size = page.viewportSize() ?? { width: 375, height: 700 };
  // 320pxは、幅1280pxの画面を400%に拡大した状態に当たる
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: size.height });
    await expectNoHorizontalScroll(page, name);
  }
  // 利用者が文字の間隔を広げても、はみ出しや欠けがない（達成基準1.4.12）
  const clipped = await page.evaluate(() => {
    const elements = [...document.body.querySelectorAll<HTMLElement>("*")];
    for (const { style } of elements) {
      style.setProperty("line-height", "1.5", "important");
      style.setProperty("letter-spacing", "0.12em", "important");
      style.setProperty("word-spacing", "0.16em", "important");
    }
    const cut = elements
      .filter(
        (element) =>
          !element.closest(".sr-only") &&
          getComputedStyle(element).overflow === "hidden" &&
          (element.scrollHeight > element.clientHeight + 1 ||
            // 省略記号を使う行はパネルで全文を読める。縦の欠けは引き続き検査する。
            (getComputedStyle(element).textOverflow !== "ellipsis" &&
              element.scrollWidth > element.clientWidth + 1)),
      )
      .map((element) => element.outerHTML.slice(0, 80));
    const wide = document.documentElement.scrollWidth > window.innerWidth;
    for (const { style } of elements)
      for (const property of ["line-height", "letter-spacing", "word-spacing"])
        style.removeProperty(property);
    return { cut, wide };
  });
  expect(clipped, `${name}: 文字の間隔`).toEqual({ cut: [], wide: false });
  await page.setViewportSize(size);
  expect(
    axe.incomplete.map(({ id, nodes }) => ({
      name,
      id,
      targets: nodes.map((node) => node.target.join(" ")),
    })),
  ).toEqual([]);
}
