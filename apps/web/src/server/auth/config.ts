import { BASE_ERROR_CODES } from "@better-auth/core/error";
import { type Mailer, passwordSchema, USERNAME_PATTERN } from "@vernis/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import {
  APIError,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
} from "better-auth/api";
import { USERNAME_ERROR_CODES, username } from "better-auth/plugins/username";
import { createDb } from "../db/client";
import * as schema from "../db/schema";
import type { Env } from "../env";
import { createMailer, deliverLater } from "../services/mailer";

const RESET_TOKEN_SECONDS = 3600;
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
  const emailChanges = new WeakSet<object>();
  const resetLinks = (userId: string) =>
    env.DB.prepare(
      "DELETE FROM verification WHERE value = ? AND identifier LIKE 'reset-password:%'",
    ).bind(userId);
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
      // 標準の削除からパスワード更新までに作られたセッションも失効させる
      onPasswordReset: async ({ user }) => {
        await env.DB.batch([
          env.DB.prepare("DELETE FROM session WHERE user_id = ?").bind(user.id),
          resetLinks(user.id),
        ]);
      },
      resetPasswordTokenExpiresIn: RESET_TOKEN_SECONDS,
      minPasswordLength: 8,
      // こちらはUTF-16の長さで数える。128文字の判定はpasswordSchemaで行う
      maxPasswordLength: 256,
      sendResetPassword: async ({ user, token }) => {
        if (!user.emailVerified) return;
        const email = await env.DB.prepare(
          "SELECT email FROM user WHERE id = ?",
        )
          .bind(user.id)
          .first<string>("email");
        if (email !== user.email) {
          await env.DB.prepare(
            "DELETE FROM verification WHERE identifier = ? AND value = ?",
          )
            .bind(`reset-password:${token}`, user.id)
            .run();
          return;
        }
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
          before: async (data, ctx) => {
            if (ctx?.path !== "/verify-email" || !data.email) return;
            emailChanges.add(ctx);
            return { data: { ...data, emailVerified: true } };
          },
          after: async (user, ctx) => {
            if (!ctx || !emailChanges.has(ctx)) return;
            await resetLinks(user.id).run();
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (
          ctx.path === "/sign-in/username" &&
          typeof ctx.body?.username === "string"
        ) {
          const loginHash = await env.DB.prepare(
            `SELECT password FROM account JOIN user ON user.id = account.user_id
             WHERE user.username = ? AND account.provider_id = 'credential'`,
          )
            .bind(ctx.body.username.toLowerCase())
            .first<string>("password");
          return { context: { loginHash } };
        }
        if (ctx.path === "/change-email") {
          const password = ctx.body?.currentPassword;
          if (ctx.body && typeof ctx.body === "object")
            Reflect.deleteProperty(ctx.body, "currentPassword");
          const session = await getAuthoritativeSessionFromCtx(ctx);
          if (!session?.session)
            throw new APIError("UNAUTHORIZED", {
              code: "UNAUTHORIZED",
              message: "Unauthorized",
            });
          if (!passwordSchema.safeParse(password).success)
            throw APIError.from(
              "BAD_REQUEST",
              BASE_ERROR_CODES.INVALID_PASSWORD,
            );
          const account =
            await ctx.context.internalAdapter.findCredentialAccount(
              session.user.id,
            );
          if (
            !account?.password ||
            !(await ctx.context.password.verify({
              hash: account.password,
              password,
            }))
          )
            throw APIError.from(
              "BAD_REQUEST",
              BASE_ERROR_CODES.INVALID_PASSWORD,
            );
          return;
        }
        if (ctx.path !== "/reset-password" && ctx.path !== "/change-password")
          return;
        if (!passwordSchema.safeParse(ctx.body?.newPassword).success)
          throw new APIError("BAD_REQUEST", {
            code: "INVALID_PASSWORD_LENGTH",
          });
        if (ctx.path === "/change-password")
          ctx.body.revokeOtherSessions = true;
      }),
      after: createAuthMiddleware(async (ctx) => {
        const session = ctx.context.newSession?.session;
        if (ctx.path === "/change-password" && session) {
          // 標準の削除からパスワード更新までに発行された分も取り消す
          await env.DB.batch([
            env.DB.prepare(
              "DELETE FROM session WHERE user_id = ? AND id <> ?",
            ).bind(session.userId, session.id),
            resetLinks(session.userId),
          ]);
          return;
        }
        if (ctx.path !== "/sign-in/username" || !session) return;
        const account = await ctx.context.internalAdapter.findCredentialAccount(
          session.userId,
        );
        if (
          account?.password &&
          "loginHash" in ctx &&
          account.password === ctx.loginHash
        )
          return;
        // username はセッション作成後、after より先にCookieを設定する
        ctx.context.responseHeaders?.delete("set-cookie");
        await ctx.context.internalAdapter.deleteSession(session.token);
        throw APIError.from(
          "UNAUTHORIZED",
          USERNAME_ERROR_CODES.INVALID_USERNAME_OR_PASSWORD,
        );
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
        "/change-email": mailRule,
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
