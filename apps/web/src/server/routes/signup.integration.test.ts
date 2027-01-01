import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createAuth } from "../auth/config";
import {
  avoidLimitReset,
  cookieOf,
  createUser,
  nextIp,
  origin,
  PASSWORD,
  send,
} from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";
import { newInvitation } from "../services/invitation-code";
import { CLAIM_MS } from "../services/invitations";
import { type SignUpAuth, signup } from "../services/signup";

const DB = env.DB;
async function invite(state: { usedAt?: number; revokedAt?: number } = {}) {
  const { code, row } = await newInvitation(Date.now(), 30);
  await DB.prepare(
    `INSERT INTO invitation (id, code_hash, code_hint, created_at, expires_at, used_at, revoked_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      row.id,
      row.codeHash,
      row.codeHint,
      row.createdAt,
      row.expiresAt,
      state.usedAt ?? null,
      state.revokedAt ?? null,
    )
    .run();
  return { code, id: row.id, expiresAt: row.expiresAt };
}
const input = (invitationCode: string, name = "alice") => ({
  invitationCode,
  username: name,
  password: PASSWORD,
  displayName: " アリス ",
  email: `${name}@example.com`,
});
const post = (body: unknown, options = {}) =>
  send("/api/v1/signup", body, options);
const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;
const invitation = (id: string) =>
  DB.prepare("SELECT used_at, used_by FROM invitation WHERE id = ?")
    .bind(id)
    .first<{ used_at: number | null; used_by: string | null }>();
const users = () =>
  DB.prepare("SELECT id, name, username, email FROM user")
    .all<Record<string, string>>()
    .then(({ results }) => results);
const unused = { used_at: null, used_by: null };

beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("最初の投稿者が登録でき、そのままログイン状態になる", async () => {
  const { code, id } = await invite();
  const response = await post(input(code, "Alice"));
  expect(response.status).toBe(201);
  const [user] = await users();
  expect(user).toMatchObject({
    name: "アリス",
    username: "alice",
    email: "alice@example.com",
  });
  expect((await invitation(id))?.used_by).toBe(user.id);
  const session = await send("/api/auth/get-session", undefined, {
    cookie: cookieOf(response),
  });
  expect(await session.json()).toMatchObject({ user: { id: user.id } });
});

test("Origin違反、入力の誤り、回数超過では招待を使わない", async () => {
  await avoidLimitReset();
  const { code, id } = await invite();
  const denied = await exports.default.fetch(`${origin}/api/v1/signup`, {
    method: "POST",
    headers: {
      Origin: "https://evil.example.com",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input(code)),
  });
  expect(denied.status).toBe(403);
  const invalid = await post({ ...input(code), password: "short" });
  expect(invalid.status).toBe(400);
  expect(await codeOf(invalid)).toBe("VALIDATION_ERROR");
  const ip = nextIp();
  for (let i = 0; i < 10; i++)
    expect((await post(input("wrong"), { ip })).status).toBe(400);
  const limited = await post(input(code), { ip });
  expect(limited.status).toBe(429);
  expect(limited.headers.get("Retry-After")).toBe("60");
  expect(await codeOf(limited)).toBe("RATE_LIMITED");
  expect(await invitation(id)).toEqual(unused);
  expect(await users()).toEqual([]);
}, 15_000);

test("TC-01-E01 TC-01-E03 IDかメールの重複では、招待を未使用のまま残す", async () => {
  await createUser("alice");
  const { code, id } = await invite();
  const email = await post({
    ...input(code, "newuser"),
    email: "Alice@Example.com",
  });
  expect(email.status).toBe(409);
  expect(await codeOf(email)).toBe("EMAIL_TAKEN");
  const username = await post({
    ...input(code, "Alice"),
    email: "new@example.com",
  });
  expect(username.status).toBe(409);
  expect(await codeOf(username)).toBe("USERNAME_TAKEN");
  expect(await invitation(id)).toEqual(unused);
  expect(await users()).toHaveLength(1);
});

test("TC-01-E02 無効なコードは理由を区別せず、重複も知らせない", async () => {
  await createUser("alice");
  const used = await invite({ usedAt: 1 });
  const revoked = await invite({ revokedAt: 1 });
  const expired = await invite();
  await DB.prepare("UPDATE invitation SET expires_at = 1 WHERE id = ?")
    .bind(expired.id)
    .run();
  for (const code of ["unknown", used.code, revoked.code, expired.code]) {
    const response = await post(input(code, "alice"));
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("INVITATION_INVALID");
  }
  expect(await users()).toHaveLength(1);
});

test("TC-05-E01 使用済みのコードで2人目は登録できない", async () => {
  const { code, id } = await invite();
  expect((await post(input(code, "first"))).status).toBe(201);
  const before = await invitation(id);
  expect(await codeOf(await post(input(code, "second")))).toBe(
    "INVITATION_INVALID",
  );
  expect(await invitation(id)).toEqual(before);
  expect(await users()).toHaveLength(1);
});

test("TC-19-E02 同じコードの同時登録は1人だけ成功する", async () => {
  const { code, id } = await invite();
  const responses = await Promise.all([
    post(input(code, "first")),
    post(input(code, "second")),
  ]);
  expect(responses.map(({ status }) => status).sort()).toEqual([201, 400]);
  const failed = responses.find(({ status }) => status === 400);
  expect(failed && (await codeOf(failed))).toBe("INVITATION_INVALID");
  const [user, ...rest] = await users();
  expect(rest).toEqual([]);
  expect((await invitation(id))?.used_by).toBe(user.id);
});

test("別のコードで同じIDを同時に登録しても、負けた側のコードは戻る", async () => {
  const codes = [await invite(), await invite()];
  const responses = await Promise.all(
    codes.map(({ code }, i) =>
      post({ ...input(code, "same"), email: `same${i}@example.com` }),
    ),
  );
  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  const lost = responses.findIndex(({ status }) => status === 409);
  expect(await codeOf(responses[lost])).toBe("USERNAME_TAKEN");
  expect(await invitation(codes[lost].id)).toEqual(unused);
  expect(await users()).toHaveLength(1);
});

test("作成前の障害は10分以内だけ招待を戻し、作成後の障害では戻さない", async () => {
  const real = createAuth(env, createExecutionContext()).api;
  const attempt = async (fault: () => Promise<unknown>, name: string) => {
    const { code, id } = await invite();
    const auth = {
      signUpEmail: async (args: Parameters<SignUpAuth["signUpEmail"]>[0]) => {
        if (name === "created") await real.signUpEmail(args);
        await fault();
        throw new Error("障害");
      },
    } as unknown as SignUpAuth;
    await expect(
      signup(DB, auth, input(code, name), new Headers()),
    ).rejects.toThrow("障害");
    return invitation(id);
  };
  expect(await attempt(async () => {}, "before")).toEqual(unused);
  vi.useFakeTimers({ toFake: ["Date"] });
  const late = await attempt(async () => {
    vi.setSystemTime(Date.now() + CLAIM_MS + 1);
  }, "late");
  expect(late?.used_at).not.toBeNull();
  const created = await attempt(async () => {}, "created");
  expect(created?.used_at).not.toBeNull();
  expect(created?.used_by).toBeNull();
  expect((await users()).map((user) => user.username)).toEqual(["created"]);
});

test("応答だけ成功しD1に利用者がいなければ、登録を成功にしない", async () => {
  const { code, id } = await invite();
  const auth = {
    signUpEmail: async () => Response.json({ user: { id: "imaginary" } }),
  } as unknown as SignUpAuth;
  await expect(signup(DB, auth, input(code), new Headers())).rejects.toThrow(
    "記録できませんでした",
  );
  expect((await invitation(id))?.used_by).toBeNull();
});

test("確認メールの配送に失敗しても、登録は成立する", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { code, id } = await invite();
  let fail = (_: Error) => {};
  const mailSend = vi.fn(
    () =>
      new Promise<void>((_, reject) => {
        fail = reject;
      }),
  );
  const context = createExecutionContext();
  const auth = createAuth(env, context, { send: mailSend }).api;
  const headers = await signup(DB, auth, input(code), new Headers());
  expect(headers.getSetCookie()).not.toEqual([]);
  await vi.waitFor(() => expect(mailSend).toHaveBeenCalledOnce());
  fail(new Error("alice@example.com"));
  await waitOnExecutionContext(context);
  const [user] = await users();
  expect((await invitation(id))?.used_by).toBe(user.id);
  expect(log).toHaveBeenCalledWith({
    mail: "verify",
    failure: "send_failed",
  });
});

test("TC-05-B02 30日の1ms前に登録が完了し、期限ちょうどには未使用でも拒否する", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const now = Date.now();
  vi.setSystemTime(now);
  const first = await invite();
  const second = await invite();
  const deadline = now + 30 * 86400000;
  expect(first.expiresAt).toBe(deadline);
  expect(second.expiresAt).toBe(deadline);
  vi.setSystemTime(deadline - 1);
  const response = await post(input(first.code));
  expect(response.status).toBe(201);
  const [user] = await users();
  expect(await invitation(first.id)).toEqual({
    used_by: user.id,
    used_at: deadline - 1,
  });
  const session = await send("/api/auth/get-session", undefined, {
    cookie: cookieOf(response),
  });
  expect(await session.json()).toMatchObject({ user: { id: user.id } });
  vi.setSystemTime(deadline);
  const rejected = await post(input(second.code, "bob"));
  expect(rejected.status).toBe(400);
  expect(await codeOf(rejected)).toBe("INVITATION_INVALID");
  expect(await invitation(second.id)).toEqual(unused);
  expect(await users()).toEqual([user]);
});
