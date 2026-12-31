import local from "../apps/web/local.json" with { type: "json" };
import { expect, heading, newAccount, signup, test } from "./fixtures/account";

test("TC-15-02 TC-15-03 作品のHTMLは、作品ドメインだけから配信する", async ({
  page,
}) => {
  await signup(page, newAccount());
  await expect(heading(page, "Drops")).toBeVisible();
  const created = await page.request.post("/api/v1/works", {
    headers: { Origin: local.vars.APP_ORIGIN },
    multipart: {
      file: {
        name: "a.html",
        mimeType: "text/html",
        buffer: Buffer.from("<p>作品の目印</p>"),
      },
    },
  });
  expect(created.status()).toBe(201);
  const shareId = (await created.json()).shareUrl.split("/").at(-1);
  const shared = await page.request.get(`/api/v1/shared/${shareId}`);
  const { contentUrl } = (await shared.json()).versions[0];
  expect(contentUrl).toMatch(`${local.vars.CONTENT_ORIGIN}/v/`);
  const work = await page.request.get(contentUrl);
  expect(work.status()).toBe(200);
  expect(await work.text()).toBe("<p>作品の目印</p>");
  const main = await page.request.get(new URL(contentUrl).pathname);
  expect(await main.text()).not.toContain("作品の目印");
});
