import type { Mailer } from "@vernis/shared";
import type { Env } from "../env";
import { logMailFailure, type MailFailure, type MailPurpose } from "../logger";
import { mailContent } from "./mail-templates";

type Message = Parameters<Mailer["send"]>[0];
type MailEnv = Pick<Env, "EMAIL" | "MAIL_FROM" | "MAIL_ALLOWLIST" | "MAIL_LOG">;

class MailError extends Error {
  constructor(readonly failure: MailFailure) {
    super(failure);
  }
}

export function createMailer(env: MailEnv): Mailer {
  const { EMAIL, MAIL_FROM, MAIL_ALLOWLIST, MAIL_LOG } = env;
  const allowed = MAIL_ALLOWLIST?.split(",").map((to) =>
    to.trim().toLowerCase(),
  );
  return {
    async send(message) {
      if (allowed && !allowed.includes(message.to.toLowerCase()))
        throw new MailError("not_allowed");
      if (MAIL_LOG) {
        // 1通を1件として書くため、同時に送っても上書きしない
        const key = `${String(Date.now()).padStart(15, "0")}-${crypto.randomUUID()}`;
        await MAIL_LOG.put(key, JSON.stringify(message));
        return;
      }
      if (!EMAIL) throw new MailError("send_failed");
      await EMAIL.send({
        ...message,
        from: { name: "Vernis", email: MAIL_FROM },
      });
    },
  };
}

/** 失敗しても例外を出さない。原文は宛先やURLを含み得るため記録しない */
export async function deliver(
  mailer: Mailer,
  purpose: MailPurpose,
  to: string,
  url: string,
) {
  try {
    await mailer.send({ to, ...mailContent(purpose, url) });
  } catch (error) {
    logMailFailure(
      purpose,
      error instanceof MailError ? error.failure : "send_failed",
    );
  }
}

/** 応答を待たせずに送る */
export function deliverLater(
  context: Pick<ExecutionContext, "waitUntil">,
  ...args: Parameters<typeof deliver>
) {
  context.waitUntil(deliver(...args));
}

/** 記録したメールを古い順に返す。ローカルとテスト専用 */
export async function readMailLog(log: R2Bucket): Promise<Message[]> {
  const { objects } = await log.list();
  const bodies = await Promise.all(objects.map(({ key }) => log.get(key)));
  return Promise.all(
    bodies.filter((body) => body !== null).map((body) => body.json<Message>()),
  );
}
