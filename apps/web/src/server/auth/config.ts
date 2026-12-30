import { type Mailer, passwordSchema, USERNAME_PATTERN } from "@vernis/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { username } from "better-auth/plugins/username";
import { createDb } from "../db/client";
import * as schema from "../db/schema";
import type { Env } from "../env";
import { createMailer, deliverLater } from "../services/mailer";

export const RESET_TOKEN_SECONDS = 3600;
const VERIFICATION_TOKEN_SECONDS = 3600;
/** 回数制限の記録を消してよいかの判断にも使う */
export const LONGEST_RATE_LIMIT_SECONDS = 60;
const mailRule = { window: LONGEST_RATE_LIMIT_SECONDS, max: 3 };

export const isValidUsername = (value: string) => USERNAME_PATTERN.test(value);

/** 直前に自分で署名したトークンから、アドレス変更の確認かどうかを読む */
function isEmailChange(token: string) {
  const payload = token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/");
  return "updateTo" in JSON.parse(atob(payload));
}

export function createAuth(
  env: Env,
  context: Pick<ExecutionContext, "waitUntil">,
  mailer: Mailer = createMailer(env),
) {
  if (!env.BETTER_AUTH_SECRET)
    throw new Error("BETTER_AUTH_SECRETが設定されていません");
  return betterAuth({
    baseURL: env.APP_ORIGIN,
    secret: env.BETTER_AUTH_SECRET,
    // 既定のログはメールアドレスを含む。失敗はhandler.tsで経路と状態だけを残す
    logger: { disabled: true },
    // 任せると、障害時にSQLと値がログに残る。例外はhandleErrorで処理する
    onAPIError: { throw: true },
    // D1は対話型トランザクションに対応しない
    database: drizzleAdapter(createDb(env.DB), {
      provider: "sqlite",
      schema,
      transaction: false,
    }),
    plugins: [
      username({
        immutableUsername: true,
        minUsernameLength: 3,
        maxUsernameLength: 30,
        usernameValidator: isValidUsername,
      }),
    ],
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      requireEmailVerification: false,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: RESET_TOKEN_SECONDS,
      minPasswordLength: 8,
      // こちらはUTF-16の長さで数える。128文字の判定はpasswordSchemaで行う
      maxPasswordLength: 256,
      sendResetPassword: async ({ user, token }) => {
        if (!user.emailVerified) return;
        // サーバーのログに残らないよう、トークンはフラグメントに置く
        const url = `${env.APP_ORIGIN}/reset-password#token=${encodeURIComponent(token)}`;
        deliverLater(context, mailer, "reset", user.email, url);
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      expiresIn: VERIFICATION_TOKEN_SECONDS,
      sendVerificationEmail: async ({ user, url, token }) => {
        const purpose = isEmailChange(token) ? "change" : "verify";
        deliverLater(context, mailer, purpose, user.email, url);
      },
    },
    user: { changeEmail: { enabled: true } },
    databaseHooks: {
      verification: {
        create: {
          // 標準の判定は期限ちょうどを有効とみなす。期限に達したら無効にする
          before: async (data) => ({
            data: {
              ...data,
              expiresAt: new Date(data.expiresAt.getTime() - 1),
            },
          }),
        },
      },
      user: {
        update: {
          // 未確認の利用者が変更した場合、標準では未確認のまま残る。
          // 新しい宛先に届いたリンクを開いた時点で、確認は済んでいる
          before: async (data, ctx) =>
            ctx?.path === "/verify-email" && data.email
              ? { data: { ...data, emailVerified: true } }
              : undefined,
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/reset-password" && ctx.path !== "/change-password")
          return;
        if (!passwordSchema.safeParse(ctx.body?.newPassword).success)
          throw new APIError("BAD_REQUEST", {
            code: "INVALID_PASSWORD_LENGTH",
          });
      }),
    },
    advanced: {
      useSecureCookies: true,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      backgroundTasks: { handler: (task) => context.waitUntil(task) },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-in/username": { window: 10, max: 3 },
        "/request-password-reset": mailRule,
        "/send-verification-email": mailRule,
      },
    },
    disabledPaths: [
      "/sign-up/email",
      "/sign-in/email",
      "/is-username-available",
      "/update-user",
    ],
  });
}
