import { expect, origin, test } from "./fixtures/account";
import {
  comments,
  openAsGuest,
  openFeedback,
  postComment,
  publish,
  react,
  reaction,
  versionHtml,
} from "./fixtures/work";

test("TC-11-02 他の人のコメントとリアクションが、30秒で反映される", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1));
  const context = await newContext();
  const viewer = await context.newPage();
  await viewer.clock.install();
  await viewer.goto(work.url);
  await openFeedback(viewer);
  await expect(viewer.getByText("コメントはまだありません。")).toBeVisible();
  await expect(reaction(viewer, "いいね", 0)).toBeVisible();
  const guest = await openAsGuest(newContext, work.url);
  await openFeedback(guest);
  await postComment(guest, "新しい感想", "ゲストA");
  await react(guest, "いいね", 0);
  await expect(viewer.getByText("新しい感想")).toHaveCount(0);
  await viewer.clock.fastForward(30_000);
  await expect(viewer.getByText("新しい感想")).toBeVisible();
  await expect(reaction(viewer, "いいね", 1)).toBeVisible();
});

test("上の行が消えても、読んでいる行の位置と下書きを保つ", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1));
  const api = `/api/v1/shared/${work.url.split("/").at(-1)}/comments`;
  const headers = { Origin: origin };
  const ids: string[] = [];
  for (let i = 0; i < 51; i++) {
    const response = await page.request.post(api, {
      headers,
      data: { body: `感想${i}。`, versionNo: 1 },
    });
    expect(response.status()).toBe(201);
    ids.push((await response.json()).id);
  }
  const context = await newContext();
  const viewer = await context.newPage();
  await viewer.clock.install();
  await viewer.goto(work.url);
  await openFeedback(viewer);
  await expect(comments(viewer)).toHaveCount(50);
  await viewer.getByLabel("コメントの本文").fill("書きかけ");
  const reading = viewer.getByText("感想20。");
  const panel = viewer.locator("#feedback-panel [data-scroll-region]");
  await reading.evaluate((element) =>
    element.scrollIntoView({ block: "center" }),
  );
  expect(await panel.evaluate((element) => element.scrollTop)).toBeGreaterThan(
    0,
  );
  await expect(reading).toBeInViewport();
  expect(await viewer.evaluate(() => window.scrollY)).toBe(0);
  const before = await reading.boundingBox();
  const close = viewer.getByRole("button", {
    name: "コメントとリアクションを閉じる",
  });
  await expect(close).toBeInViewport();
  await close.click();
  await openFeedback(viewer);
  await expect(close).toBeFocused();
  await expect(reading).toBeInViewport();
  expect((await reading.boundingBox())?.y).toBe(before?.y);
  // 投稿者の回数制限を使い切っているため、別のIPアドレスから消す
  for (const id of ids.slice(0, 3)) {
    const response = await page.request.delete(`${api}/${id}`, {
      headers: { ...headers, "CF-Connecting-IP": "203.0.113.9" },
    });
    expect(response.status()).toBe(204);
  }
  await viewer.clock.fastForward(30_000);
  await expect(viewer.getByText("感想0。")).toHaveCount(0);
  await expect(viewer.getByText("感想50。")).toHaveCount(1);
  await expect(reading).toBeInViewport();
  expect(await viewer.evaluate(() => window.scrollY)).toBe(0);
  const after = await reading.boundingBox();
  expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
  await expect(viewer.getByLabel("コメントの本文")).toHaveValue("書きかけ");
});

test("TC-19-E04 閲覧中に作品や版が消えたら、投稿したときに案内する", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1), versionHtml(2));
  const guest = await openAsGuest(newContext, work.url);
  await openFeedback(guest);
  await guest.getByLabel("名前", { exact: true }).fill("ゲストA");
  await guest.getByLabel("コメントの本文").fill("感想");
  await work.deleteVersion(2);
  const submit = guest.getByRole("button", { name: "コメントする" });
  await submit.click();
  await expect(guest.getByText("rev2は削除されました。")).toBeVisible();
  await expect(guest.getByLabel("コメントの本文")).toHaveValue("感想");
  await expect(guest.getByText("コメントはまだありません。")).toBeVisible();
  await guest.getByRole("button", { name: "最新のrevを見る" }).click();
  await expect(guest.locator("iframe")).toBeVisible();
  await work.remove();
  await submit.click();
  await expect(
    guest.getByRole("heading", { name: "Dropを表示できません" }),
  ).toBeVisible();
  await expect(
    guest.getByText(
      "Dropが削除されたか、非公開になったか、URLが間違っている可能性があります。",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(guest.locator("iframe")).toHaveCount(0);
});
