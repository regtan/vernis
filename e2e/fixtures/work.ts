import type { Page } from "@playwright/test";
import {
  expect,
  heading,
  type NewContext,
  newAccount,
  origin,
  signup,
} from "./account";

/** 本文に目印を入れた、版ごとのHTML */
export const versionHtml = (no: number, body = "") =>
  `<!doctype html><title>朝の空</title><p>版の目印${no}。</p>${body}`;
const multipart = (html: string) => ({
  file: {
    name: "sample.html",
    mimeType: "text/html",
    buffer: Buffer.from(html),
  },
});
const headers = { Origin: origin };

/** 登録した投稿者として、画面を通さずに作品を操作する */
export async function publish(page: Page, ...versions: string[]) {
  return publishAs(page, newAccount(), ...versions);
}

export async function publishAs(
  page: Page,
  account: ReturnType<typeof newAccount>,
  ...versions: string[]
) {
  await signup(page, account);
  await expect(heading(page, "Drops")).toBeVisible();
  const call = async (
    method: "post" | "delete",
    path: string,
    html?: string,
  ) => {
    const response = await page.request[method](`/api/v1/works${path}`, {
      headers,
      ...(html !== undefined && { multipart: multipart(html) }),
    });
    expect(response.ok(), `${method} ${path}`).toBe(true);
    return response;
  };
  const [first, ...rest] = versions;
  const created = await (await call("post", "", first)).json();
  const id: string = created.id;
  const work = {
    id,
    url: created.shareUrl as string,
    addVersion: (html: string) => call("post", `/${id}/versions`, html),
    deleteVersion: (no: number) => call("delete", `/${id}/versions/${no}`),
    remove: () => call("delete", `/${id}`),
  };
  for (const html of rest) await work.addVersion(html);
  return work;
}

export async function openAsGuest(newContext: NewContext, url: string) {
  const context = await newContext();
  const page = await context.newPage();
  await page.goto(url);
  return page;
}
export const workFrame = (page: Page) =>
  page.frameLocator('iframe[title="朝の空"]');

export const comments = (page: Page) =>
  page.getByRole("list", { name: "コメントの一覧" }).getByRole("listitem");

export async function openFeedback(page: Page) {
  const toggle = page.locator('button[aria-controls="feedback-panel"]');
  if ((await toggle.getAttribute("aria-expanded")) === "false")
    await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}
export async function postComment(page: Page, body: string, name?: string) {
  await openFeedback(page);
  if (name !== undefined)
    await page.getByLabel("名前", { exact: true }).fill(name);
  await page.getByLabel("コメントの本文").fill(body);
  await page.getByRole("button", { name: "コメントする" }).click();
  await expect(page.getByText("コメントを投稿しました")).toBeVisible();
}
export const reaction = (page: Page, label: string, count: number) =>
  page.getByRole("button", { name: `${label} ${count}件`, exact: true });

/** 確定した件数で確かめられるよう、応答を待つ */
export async function react(page: Page, label: string, count: number) {
  await openFeedback(page);
  const response = page.waitForResponse(
    (r) => /\/reactions\/\w+$/.test(r.url()) && r.request().method() !== "GET",
  );
  await reaction(page, label, count).click();
  expect((await response).status()).toBe(200);
}
