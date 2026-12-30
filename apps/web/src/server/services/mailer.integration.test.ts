import { env, exports } from "cloudflare:workers";
import { expect, test, vi } from "vitest";
import { createMailer, deliver, readMailLog } from "./mailer";

test("記録先があれば外部へ送らず、同時の2通も3用途も全項目を残す", async () => {
  const send = vi.fn();
  const mailer = createMailer({
    MAIL_LOG: env.MAIL_LOG,
    MAIL_FROM: env.MAIL_FROM,
    EMAIL: { send } as unknown as SendEmail,
  });
  const url = "https://app.example.com/?a=1&b=2";
  await Promise.all([
    deliver(mailer, "verify", "first@example.com", url),
    deliver(mailer, "change", "second@example.com", url),
  ]);
  await deliver(mailer, "reset", "third@example.com", url);
  const mails = await readMailLog(env.MAIL_LOG);
  expect(mails.map((mail) => mail.to).sort()).toEqual([
    "first@example.com",
    "second@example.com",
    "third@example.com",
  ]);
  for (const mail of mails) {
    expect(mail.subject).toContain("Vernis");
    expect(mail.text).toContain(url);
    expect(mail.html).toContain("https://app.example.com/?a=1&amp;b=2");
  }
  expect(send).not.toHaveBeenCalled();
  const response = await exports.default.fetch("http://localhost/__dev/mails");
  expect(await response.json()).toEqual(mails);
});
