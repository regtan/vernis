import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { migrateDb, resetDb } from "../db/test-db";
import { createApp } from "../routes/api";
import { readMailLog } from "../services/mailer";
import { createAuth } from "./config";
import { requireAuth } from "./require-auth";
import {
  cookieOf,
  createUser,
  login,
  nextIp,
  origin,
  PASSWORD,
  send,
} from "./test-auth";

const tables = ["user", "account", "session", "verification", "rate_limit"];
async function clearMails() {
  const { objects } = await env.MAIL_LOG.list();
  await Promise.all(objects.map(({ key }) => env.MAIL_LOG.delete(key)));
}
const mails = () => readMailLog(env.MAIL_LOG);

const app = createApp();
app.use("/api/v1/me", requireAuth);
app.get("/api/v1/me", (c) =>
  c.json({ id: (c.var as unknown as { userId: string }).userId }),
);
async function me(cookie: string) {
  const context = createExecutionContext();
  const response = await app.request(
    "/api/v1/me",
    { headers: { Cookie: cookie } },
    env,
    context,
  );
  await waitOnExecutionContext(context);
  return response;
}

beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  await clearMails();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("TC-17-01 パスワードはハッシュだけを保存する", async () => {
  const user = await createUser("Alice");
  const account = await env.DB.prepare(
    "SELECT password FROM account WHERE user_id = ?",
  )
    .bind(user.id)
    .first<{ password: string }>();
  expect(account?.password).toMatch(/^[a-f0-9]{32}:[a-f0-9]{128}$/);
  for (const table of tables) {
    const { results } = await env.DB.prepare(`SELECT * FROM ${table}`).all();
    expect(JSON.stringify(results)).not.toContain(PASSWORD);
  }
  expect(
    await env.DB.prepare("SELECT username FROM user").first("username"),
  ).toBe("alice");
});

test("TC-17-E02 ログインは10秒に3回まで、待てば再試行できる", async () => {
  await createUser("alice");
  vi.useFakeTimers({ toFake: ["Date"] });
  const ip = nextIp();
  const attempt = (password: string) =>
    send("/api/auth/sign-in/username", { username: "alice", password }, { ip });
  for (let i = 0; i < 3; i++)
    expect((await attempt("wrong-password")).status).toBe(401);
  const limited = await attempt(PASSWORD);
  expect(limited.status).toBe(429);
  const seconds = Number(limited.headers.get("Retry-After"));
  expect(seconds).toBeGreaterThan(0);
  expect(seconds).toBeLessThanOrEqual(10);
  expect((await login("alice")).response.status).toBe(200);
  vi.setSystemTime(Date.now() + 11_000);
  expect((await attempt(PASSWORD)).status).toBe(200);
});

test("TC-17-E02 再設定の申請は1分に3回まで", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const ip = nextIp();
  const attempt = () =>
    send(
      "/api/auth/request-password-reset",
      { email: "nobody@example.com" },
      { ip },
    );
  for (let i = 0; i < 3; i++) expect((await attempt()).status).toBe(200);
  const limited = await attempt();
  expect(limited.status).toBe(429);
  expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(10);
  vi.setSystemTime(Date.now() + 61_000);
  expect((await attempt()).status).toBe(200);
});

test("無効にした経路と、使わない経路は404になる", async () => {
  const body = {
    username: "mallory",
    email: "mallory@example.com",
    password: PASSWORD,
    name: "x",
  };
  for (const path of [
    "/sign-up/email",
    "/sign-in/email",
    "/is-username-available",
    "/update-user",
    "/delete-user",
    "/sign-up/email/",
    "/%73ign-up/email",
  ])
    expect((await send(`/api/auth${path}`, body)).status).toBe(404);
  expect((await send("/api/auth/reset-password/token")).status).toBe(404);
  expect(
    await env.DB.prepare("SELECT count(*) AS n FROM user").first("n"),
  ).toBe(0);
  const auth = createAuth(env, createExecutionContext());
  expect(
    (
      await auth.handler(
        new Request(`${origin}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      )
    ).status,
  ).toBe(404);
});

test("未確認でもログインでき、Cookieの属性と認証の終了が正しい", async () => {
  const user = await createUser("alice");
  expect(user.emailVerified).toBe(false);
  const { response, cookie } = await login("ALICE");
  expect(response.status).toBe(200);
  const [header] = response.headers.getSetCookie();
  for (const attribute of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"])
    expect(header.toLowerCase()).toContain(attribute.toLowerCase());
  expect(header.toLowerCase()).not.toContain("domain");
  const authenticated = await me(cookie);
  expect(await authenticated.json()).toEqual({ id: user.id });
  expect((await me("")).status).toBe(401);
  expect((await me(cookie.replace("=", "=x"))).status).toBe(401);
  const out = await send("/api/auth/sign-out", {}, { cookie });
  expect(out.status).toBe(200);
  const denied = await me(cookie);
  expect(denied.status).toBe(401);
  expect(await denied.json()).toMatchObject({
    error: { code: "UNAUTHENTICATED" },
  });
});

test("再設定メールは確認済みの宛先だけに、1時間有効なリンクで届く", async () => {
  const user = await createUser("alice");
  expect((await mails()).map((mail) => mail.to)).toEqual(["alice@example.com"]);
  await clearMails();
  const request = () =>
    send("/api/auth/request-password-reset", { email: "alice@example.com" });
  expect((await request()).status).toBe(200);
  expect(await mails()).toEqual([]);

  await env.DB.prepare("UPDATE user SET email_verified = 1").run();
  await env.DB.prepare("DELETE FROM verification").run();
  const before = Date.now();
  expect((await request()).status).toBe(200);
  await vi.waitFor(async () => expect(await mails()).toHaveLength(1));
  const [mail] = await mails();
  expect(mail.to).toBe(user.email);
  expect(mail.text).toContain(`${origin}/reset-password#token=`);
  const expiresAt = await env.DB.prepare(
    "SELECT expires_at FROM verification",
  ).first<number>("expires_at");
  expect(Math.abs((expiresAt ?? 0) - before - 3_600_000)).toBeLessThan(5_000);
});

async function requestReset(email: string) {
  await clearMails();
  const response = await send("/api/auth/request-password-reset", { email });
  await vi.waitFor(async () => expect(await mails()).toHaveLength(1));
  const token = (await mails())[0].text.match(/#token=(\S+)/)?.[1];
  return { response, token };
}
const reset = (token: string | undefined, newPassword: string) =>
  send("/api/auth/reset-password", { token, newPassword });

test("TC-03-01 TC-03-02 再設定すると、旧パスワードと全端末のセッションが無効になる", async () => {
  await createUser("alice");
  await env.DB.prepare("UPDATE user SET email_verified = 1").run();
  const devices = [await login("alice"), await login("alice")];
  const older = await requestReset("alice@example.com");
  for (const { cookie } of devices) expect((await me(cookie)).status).toBe(200);
  const { token } = await requestReset("alice@example.com");
  expect((await reset(token, "new-password-1")).status).toBe(200);
  for (const { cookie } of devices) expect((await me(cookie)).status).toBe(401);
  expect((await login("alice")).response.status).toBe(401);
  expect((await login("alice", "new-password-1")).response.status).toBe(200);

  expect((await reset(older.token, "another-password")).status).toBe(400);
  const again = await reset(token, "new-password-2");
  expect(again.status).toBe(400);
  expect((await login("alice", "new-password-1")).response.status).toBe(200);
});

test("TC-03-E01 リンクは3599秒まで使え、3600秒で無効になる", async () => {
  await createUser("alice");
  await env.DB.prepare("UPDATE user SET email_verified = 1").run();
  let current = PASSWORD;
  for (const [seconds, status] of [
    [3599, 200],
    [3600, 400],
    [3601, 400],
  ]) {
    vi.useFakeTimers({ toFake: ["Date"] });
    const now = Date.now();
    vi.setSystemTime(now);
    const { token } = await requestReset("alice@example.com");
    vi.setSystemTime(now + seconds * 1000);
    const next = `password-${seconds}`;
    expect((await reset(token, next)).status).toBe(status);
    if (status === 200) current = next;
    expect((await login("alice", current)).response.status).toBe(200);
    vi.useRealTimers();
  }
});

test("TC-03-E02 TC-17-E03 登録や確認の有無が応答から分からない", async () => {
  await createUser("verified");
  await env.DB.prepare("UPDATE user SET email_verified = 1").run();
  await createUser("unverified");
  await clearMails();
  const shape = async (response: Response) => ({
    status: response.status,
    body: await response.text(),
  });
  const resets = [];
  for (const name of ["verified", "unverified", "nobody"])
    resets.push(
      await shape(
        await send("/api/auth/request-password-reset", {
          email: `${name}@example.com`,
        }),
      ),
    );
  expect(resets[1]).toEqual(resets[0]);
  expect(resets[2]).toEqual(resets[0]);
  const logins = [];
  for (const name of ["verified", "nobody"])
    logins.push(await shape((await login(name, "wrong-password")).response));
  expect(logins[0].status).toBe(401);
  expect(logins[1]).toEqual(logins[0]);
  await vi.waitFor(async () => expect(await mails()).toHaveLength(1));
  expect((await mails())[0].to).toBe("verified@example.com");
});

test("再設定と変更でも、パスワードは文字数で判定する", async () => {
  await createUser("alice");
  const { cookie } = await login("alice");
  const change = (newPassword: string) =>
    send(
      "/api/auth/change-password",
      { currentPassword: PASSWORD, newPassword },
      { cookie },
    );
  expect((await change("😀".repeat(7))).status).toBe(400);
  expect((await change("😀".repeat(129))).status).toBe(400);
  const longest = "😀".repeat(128);
  expect((await change(longest)).status).toBe(200);
  expect((await login("alice", longest)).response.status).toBe(200);
});

test("未確認の利用者も、新しい宛先のリンクで確認済みになる", async () => {
  await createUser("alice");
  await clearMails();
  const { cookie } = await login("alice");
  const requested = await send(
    "/api/auth/change-email",
    {
      currentPassword: PASSWORD,
      newEmail: "new@example.com",
      callbackURL: "/settings",
    },
    { cookie },
  );
  expect(requested.status).toBe(200);
  await vi.waitFor(async () => expect(await mails()).toHaveLength(1));
  const [mail] = await mails();
  expect(mail.to).toBe("new@example.com");
  expect(mail.subject).toContain("新しいメールアドレス");
  const row = () =>
    env.DB.prepare("SELECT email, email_verified FROM user").first();
  expect(await row()).toEqual({
    email: "alice@example.com",
    email_verified: 0,
  });
  const link = mail.text.match(/^http.*$/m)?.[0] ?? "";
  const opened = await send(link.slice(origin.length));
  expect(opened.status).toBe(302);
  expect(await row()).toEqual({ email: "new@example.com", email_verified: 1 });
});

test("TC-19-E05 登録時の配送に失敗しても、後から再送できる", async () => {
  const failing = { send: () => Promise.reject(new Error("障害")) };
  const context = createExecutionContext();
  await createAuth(env, context, failing).api.signUpEmail({
    body: {
      username: "alice",
      password: PASSWORD,
      name: "アリス",
      email: "alice@example.com",
    },
  });
  await waitOnExecutionContext(context);
  expect(await mails()).toEqual([]);
  const { cookie } = await login("alice");
  const session = async () =>
    (await send("/api/auth/get-session", undefined, { cookie })).json<{
      user: { id: string; email: string; emailVerified: boolean };
    }>();
  const { user } = await session();
  expect(user).toMatchObject({
    email: "alice@example.com",
    emailVerified: false,
  });
  const resent = await send(
    "/api/auth/send-verification-email",
    { email: user.email, callbackURL: "/settings?verified=1" },
    { cookie },
  );
  expect(resent.status).toBe(200);
  await vi.waitFor(async () => expect(await mails()).toHaveLength(1));
  const [mail] = await mails();
  expect(mail.to).toBe(user.email);
  const link = mail.text.match(/^http.*$/m)?.[0] ?? "";
  expect(new URL(link).origin).toBe(origin);
  const opened = await send(link.slice(origin.length), undefined, { cookie });
  expect(opened.status).toBe(302);
  expect(opened.headers.get("location")).toMatch(/\/settings\?verified=1$/);
  expect(await session()).toMatchObject({
    user: { id: user.id, email: user.email, emailVerified: true },
  });
});

test("認証の失敗のログに、入力値を含めない", async () => {
  const spies = (["log", "info", "warn", "error", "debug"] as const).map(
    (level) => vi.spyOn(console, level).mockImplementation(() => {}),
  );
  await createUser("alice");
  await login("alice", "private-password");
  await login("private-user");
  await send("/api/auth/request-password-reset", {
    email: "private-mail@example.com",
  });
  await send("/api/auth/reset-password", {
    token: "private-token",
    newPassword: "private-password",
  });
  const output = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
  expect(output).toContain("AUTH_ERROR");
  expect(output).not.toMatch(/private-|alice/);
  expect(cookieOf((await login("private-user")).response)).toBe("");
});

async function verifiedAlice() {
  await createUser("alice");
  await env.DB.prepare("UPDATE user SET email_verified = 1").run();
  return requestReset("alice@example.com");
}

test("照合後に再設定が完了するとセッションを残さず通常のログイン失敗を返す", async () => {
  const { token } = await verifiedAlice();
  const context = createExecutionContext();
  const auth = createAuth(env, context);
  const { internalAdapter } = await auth.$context;
  const create = internalAdapter.createSession;
  vi.spyOn(internalAdapter, "createSession").mockImplementationOnce(
    async (...args) => {
      expect((await reset(token, "new-password")).status).toBe(200);
      return create(...args);
    },
  );
  const response = await auth.api.signInUsername({
    body: { username: "Alice", password: PASSWORD },
    asResponse: true,
  });
  await waitOnExecutionContext(context);
  const failed = await login("missing");
  expect(response.status).toBe(401);
  expect(await response.text()).toBe(await failed.response.text());
  expect(cookieOf(response)).toBe("");
  expect(
    await env.DB.prepare("SELECT count(*) AS n FROM session").first("n"),
  ).toBe(0);
});

test("セッション削除からパスワード更新までに成立したログインも失効する", async () => {
  const { token } = await verifiedAlice();
  const context = createExecutionContext();
  const auth = createAuth(env, context);
  const { internalAdapter } = await auth.$context;
  const update = internalAdapter.updatePassword;
  let cookie = "";
  vi.spyOn(internalAdapter, "updatePassword").mockImplementationOnce(
    async (...args) => {
      cookie = (await login("alice")).cookie;
      expect((await me(cookie)).status).toBe(200);
      return update(...args);
    },
  );
  await auth.api.resetPassword({
    body: { token, newPassword: "new-password" },
  });
  await waitOnExecutionContext(context);
  expect(cookie).not.toBe("");
  expect((await me(cookie)).status).toBe(401);
});

const changeEmail = (cookie: string, newEmail: string, ip = nextIp()) =>
  send(
    "/api/auth/change-email",
    { currentPassword: PASSWORD, newEmail, callbackURL: "/settings" },
    { cookie, ip },
  );
test("メール変更は未ログインなら401、不正なパスワードなら送信も変更もしない", async () => {
  await createUser("alice");
  const { cookie } = await login("alice");
  await clearMails();
  const path = "/api/auth/change-email";
  const newEmail = "new@example.com";
  expect((await send(path, { newEmail })).status).toBe(401);
  for (const currentPassword of [
    undefined,
    123,
    "a".repeat(129),
    "wrong-password",
  ]) {
    const response = await send(
      path,
      { newEmail, currentPassword },
      { cookie },
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "INVALID_PASSWORD" });
  }
  expect(await mails()).toHaveLength(0);
  expect(
    await env.DB.prepare("SELECT email,email_verified FROM user").first(),
  ).toEqual({ email: "alice@example.com", email_verified: 0 });
});

test("メール変更のパスワード誤りも1分3回まで", async () => {
  await createUser("alice");
  const { cookie } = await login("alice");
  await clearMails();
  vi.useFakeTimers({ toFake: ["Date"] });
  const ip = nextIp();
  for (let i = 0; i < 3; i++) {
    const response = await send(
      "/api/auth/change-email",
      { newEmail: "new@example.com", currentPassword: "wrong-password" },
      { cookie, ip },
    );
    expect(response.status).toBe(400);
    vi.setSystemTime(Date.now() + 11000);
  }
  expect((await changeEmail(cookie, "new@example.com", ip)).status).toBe(429);
  expect(await mails()).toHaveLength(0);
});

test("変更先の登録有無で応答を変えない", async () => {
  await createUser("alice");
  await createUser("bob");
  const { cookie } = await login("alice");
  await clearMails();
  const used = await changeEmail(cookie, "bob@example.com");
  expect(used.status).toBe(200);
  expect(await mails()).toHaveLength(0);
  const fresh = await changeEmail(cookie, "new@example.com");
  expect(fresh.status).toBe(used.status);
  expect(await fresh.json()).toEqual(await used.json());
});

async function changeLink() {
  const { cookie } = await login("alice");
  await clearMails();
  expect((await changeEmail(cookie, "new@example.com")).status).toBe(200);
  await vi.waitFor(async () => expect(await mails()).toHaveLength(1));
  const link = (await mails())[0].text.match(/^http.*$/m)?.[0] ?? "";
  await clearMails();
  return link.slice(origin.length);
}
test("変更確定で旧アドレスの再設定リンクを失効させる", async () => {
  const { token } = await verifiedAlice();
  const link = await changeLink();
  expect((await send(link)).status).toBe(302);
  expect((await reset(token, "new-password")).status).toBe(400);
});
test("宛先取得後、トークン保存前に変更が確定したら送らない", async () => {
  await verifiedAlice();
  const link = await changeLink();
  const context = createExecutionContext();
  const auth = createAuth(env, context);
  const { internalAdapter } = await auth.$context;
  const create = internalAdapter.createVerificationValue;
  const insert = vi
    .spyOn(internalAdapter, "createVerificationValue")
    .mockImplementationOnce(async (...args) => {
      expect((await send(link)).status).toBe(302);
      return create(...args);
    });
  await auth.api.requestPasswordReset({ body: { email: "alice@example.com" } });
  await waitOnExecutionContext(context);
  expect(insert).toHaveBeenCalledOnce();
  expect(await mails()).toHaveLength(0);
  expect(
    await env.DB.prepare(
      "SELECT id FROM verification WHERE identifier LIKE 'reset-password:%'",
    ).first(),
  ).toBeNull();
});
test("変更確認メールも1分に3通まで", async () => {
  await createUser("alice");
  const { cookie } = await login("alice");
  await clearMails();
  vi.useFakeTimers({ toFake: ["Date"] });
  const ip = nextIp();
  for (let i = 0; i < 4; i++) {
    vi.setSystemTime(Date.now() + 11000);
    expect((await changeEmail(cookie, `next${i}@example.com`, ip)).status).toBe(
      i === 3 ? 429 : 200,
    );
  }
  await vi.waitFor(async () => expect(await mails()).toHaveLength(3));
});

test("パスワード変更成功時だけ新しいセッションに切り替え、再設定リンクを失効する", async () => {
  await createUser("alice");
  await env.DB.prepare("UPDATE user SET email_verified = 1").run();
  const { token } = await requestReset("alice@example.com");
  const { cookie } = await login("alice");
  const other = await login("alice");
  const change = (currentPassword: string) =>
    send(
      "/api/auth/change-password",
      {
        currentPassword,
        newPassword: "another-password",
        revokeOtherSessions: false,
      },
      { cookie },
    );
  expect((await change("wrong-password")).ok).toBe(false);
  for (const old of [cookie, other.cookie])
    expect((await me(old)).status).toBe(200);
  const response = await change(PASSWORD);
  expect(response.status).toBe(200);
  for (const old of [cookie, other.cookie])
    expect((await me(old)).status).toBe(401);
  expect((await me(cookieOf(response))).status).toBe(200);
  expect((await reset(token, "other-password")).status).toBe(400);
});

test.each(["/api/auth/sign-in/username", "/api/v1/signup"])(
  "%s は64KBを超える本文を拒否する",
  async (path) => {
    const response = await send(path, { body: "a".repeat(65536) });
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR" },
    });
  },
);

test("APIのエラー応答も保存と種類の誤判定を防ぐ", async () => {
  const response = await send("/api/missing");
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(response.headers.get("Content-Security-Policy")).toContain(
    "base-uri 'none'; form-action 'self'",
  );
});

test("パスワード更新直前に作られたセッションも失効する", async () => {
  await createUser("alice");
  const { cookie } = await login("alice");
  await env.DB.prepare(`CREATE TRIGGER concurrent_login BEFORE UPDATE OF password ON account BEGIN
    INSERT INTO session(id,token,user_id,expires_at,updated_at)
    VALUES ('concurrent','concurrent',NEW.user_id,(unixepoch()+3600)*1000,unixepoch()*1000);
  END`).run();
  try {
    const response = await send(
      "/api/auth/change-password",
      { currentPassword: PASSWORD, newPassword: "another-password" },
      { cookie },
    );
    expect(response.status).toBe(200);
    expect((await me(cookieOf(response))).status).toBe(200);
    expect(
      await env.DB.prepare("SELECT count(*) AS total FROM session").first(
        "total",
      ),
    ).toBe(1);
  } finally {
    await env.DB.prepare("DROP TRIGGER concurrent_login").run();
  }
});
