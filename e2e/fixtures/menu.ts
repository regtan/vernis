import type { Page } from "@playwright/test";
import { expect } from "./account";

export async function openMenu(page: Page) {
  const toggle = page.getByRole("button", { name: "メニュー" });
  if ((await toggle.getAttribute("aria-expanded")) !== "true")
    await toggle.click();
  await expect(
    page.getByRole("navigation", { name: "メニュー" }),
  ).toBeVisible();
}
