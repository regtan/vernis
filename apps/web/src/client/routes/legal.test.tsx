// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { contactEmail } from "../contact";
import { showApp } from "../test-app";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const pages = [
  ["/terms", "利用規約"],
  ["/privacy", "プライバシーポリシー"],
] as const;
test.each(pages)(
  "未ログインで%sの全節と連絡先を表示する",
  async (path, name) => {
    showApp(path, null);
    await screen.findByRole("heading", { level: 1, name });
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(8);
    const footer = within(screen.getByRole("contentinfo"));
    expect(
      footer.getByRole("link", { name: "お問い合わせ" }).getAttribute("href"),
    ).toBe(`mailto:${contactEmail}`);
    for (const [href, title] of pages)
      expect(
        footer.getByRole("link", { name: title }).getAttribute("href"),
      ).toBe(href);
  },
);
test("登録フォームから規約を別タブで開く", async () => {
  showApp("/signup", null);
  const button = await screen.findByRole<HTMLButtonElement>("button", {
    name: "登録する",
  });
  const form = within(button.form as HTMLFormElement);
  for (const [href, name] of pages) {
    const link = form.getByRole("link", { name });
    expect(link.getAttribute("href")).toBe(href);
    expect(link.getAttribute("target")).toBe("_blank");
  }
});
