// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { alice, showApp } from "../test-app";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError()));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function showMenuButton() {
  showApp("/works", alice);
  return screen.findByRole("button", { name: "メニュー" });
}

test("最初は閉じていてボタンで開閉できる", async () => {
  const button = await showMenuButton();
  const panel = document.getElementById(
    button.getAttribute("aria-controls") ?? "",
  );
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(panel?.hidden).toBe(true);
  fireEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(panel?.hidden).toBe(false);
  fireEvent.click(button);
  expect(panel?.hidden).toBe(true);
});

test("Escapeで閉じてボタンに戻る", async () => {
  const button = await showMenuButton();
  fireEvent.click(button);
  const link = screen.getByRole("link", { name: "招待" });
  link.focus();
  fireEvent.keyDown(link, { key: "Escape" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(button);
});

test.each(["Drops", "設定"])(
  "%sを選ぶと同じ画面でも別画面でも閉じる",
  async (name) => {
    const button = await showMenuButton();
    fireEvent.click(button);
    expect(
      screen.getByRole("link", { name: "Drops" }).getAttribute("aria-current"),
    ).toBe("page");
    fireEvent.click(screen.getByRole("link", { name }));
    expect(button.getAttribute("aria-expanded")).toBe("false");
    if (name === "設定") {
      await screen.findByRole("heading", { name });
      expect(document.activeElement).toBe(screen.getByRole("main"));
    }
  },
);

test("未ログインではログインリンクだけを出す", async () => {
  showApp("/login", null);
  await screen.findByRole("link", { name: "ログイン" });
  expect(screen.queryByRole("button", { name: "メニュー" })).toBeNull();
});
