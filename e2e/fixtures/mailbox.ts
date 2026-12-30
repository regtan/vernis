import type { APIRequestContext } from "@playwright/test";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}
const subjects = {
  verify: "メールアドレスの確認",
  change: "新しいメールアドレスの確認",
  reset: "パスワードの再設定",
};
export type Purpose = keyof typeof subjects;

/** 記録位置より後に届いた、宛先と用途が一致するメールだけを選ぶ */
export const select = (
  mails: Mail[],
  since: number,
  to: string,
  purpose: Purpose,
) =>
  mails
    .slice(since)
    .filter(
      (mail) =>
        mail.to === to && mail.subject === `【Vernis】${subjects[purpose]}`,
    );

export function mailbox(request: APIRequestContext) {
  const all = async (): Promise<Mail[]> =>
    (await request.get("/__dev/mails")).json();
  return {
    all,
    position: async () => (await all()).length,
    /** 届くまで待ち、リンクを返す。未着でも本文は出力しない */
    async link(to: string, purpose: Purpose, since = 0) {
      const deadline = Date.now() + 5_000;
      do {
        const mail = select(await all(), since, to, purpose).at(-1);
        const url = mail?.text.match(/^https?:\/\/\S+$/m)?.[0];
        if (url) return url;
        await new Promise((resolve) => setTimeout(resolve, 100));
      } while (Date.now() < deadline);
      throw new Error(`メールが届きませんでした: ${purpose}`);
    },
  };
}
