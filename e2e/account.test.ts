import { expect, test } from "vitest";
import { type Mail, select } from "./fixtures/mailbox";

test("記録位置より後の、宛先と用途が一致するメールだけを選ぶ", () => {
  const mail = (to: string, subject: string, text: string): Mail => ({
    to,
    subject: `【Vernis】${subject}`,
    text,
  });
  const reset = "パスワードの再設定";
  const old = mail("a@example.com", reset, "old");
  const mails = [
    old,
    mail("a@example.com", "メールアドレスの確認", "verify"),
    mail("b@example.com", reset, "other"),
  ];
  expect(select(mails, 1, "a@example.com", "reset")).toEqual([]);
  const latest = mail("a@example.com", reset, "new");
  expect(select([...mails, latest], 1, "a@example.com", "reset")).toEqual([
    latest,
  ]);
  expect(select(mails, 0, "a@example.com", "change")).toEqual([]);
});
