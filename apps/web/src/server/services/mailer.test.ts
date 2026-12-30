import { afterEach, expect, test, vi } from "vitest";
import { mailContent } from "./mail-templates";
import { createMailer, deliver, deliverLater } from "./mailer";

const MAIL_FROM = "noreply@example.com";
const url = `https://app.example.com/?token=secret-token&next="'><b x="1">`;
afterEach(() => {
  vi.restoreAllMocks();
});

test("3用途の件名と操作が異なり、HTMLと平文が同じリンクを指す", () => {
  const mails = (["verify", "change", "reset"] as const).map((purpose) =>
    mailContent(purpose, url),
  );
  expect(new Set(mails.map((mail) => mail.subject)).size).toBe(3);
  for (const { text, html } of mails) {
    expect(text).toContain(`\n${url}\n`);
    const tags = html.match(/<a [^>]*>/g);
    expect(tags).toHaveLength(1);
    const href = tags?.[0].match(/^<a href="([^"]*)">$/)?.[1];
    expect(
      href
        ?.replaceAll("&quot;", '"')
        .replaceAll("&#39;", "'")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&amp;", "&"),
    ).toBe(url);
    expect(html).not.toContain("<b x");
  }
});

test("配送の失敗は1回だけ試し、用途と種別だけを記録する", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const send = vi.fn().mockRejectedValue(new Error(`failed: ${url}`));
  const EMAIL = { send } as unknown as SendEmail;
  const MAIL_ALLOWLIST = "owner@example.com, Second@example.com";
  const mailer = createMailer({ EMAIL, MAIL_FROM, MAIL_ALLOWLIST });
  await deliver(mailer, "reset", "second@example.com", url);
  expect(send).toHaveBeenCalledOnce();
  expect(log.mock.calls).toEqual([[{ mail: "reset", failure: "send_failed" }]]);

  await deliver(mailer, "verify", "other@example.com", url);
  expect(send).toHaveBeenCalledOnce();
  expect(log.mock.calls[1]).toEqual([
    { mail: "verify", failure: "not_allowed" },
  ]);

  await deliver(createMailer({ MAIL_FROM }), "change", "a@example.com", url);
  expect(log.mock.calls[2]).toEqual([
    { mail: "change", failure: "send_failed" },
  ]);
});

test("本番では許可リストなしで、差出人を付けて送る", async () => {
  const send = vi.fn().mockResolvedValue({ messageId: "1" });
  const mailer = createMailer({
    EMAIL: { send } as unknown as SendEmail,
    MAIL_FROM,
  });
  await deliver(mailer, "verify", "anyone@example.com", url);
  expect(send).toHaveBeenCalledWith({
    to: "anyone@example.com",
    from: { name: "Vernis", email: MAIL_FROM },
    ...mailContent("verify", url),
  });
});

test("送信の完了を待たずに処理を戻す", async () => {
  let finish = () => {};
  const send = () =>
    new Promise<void>((resolve) => {
      finish = resolve;
    });
  const waitUntil = vi.fn();
  deliverLater({ waitUntil }, { send }, "verify", "a@example.com", url);
  expect(waitUntil).toHaveBeenCalledOnce();
  finish();
  await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined();
});
