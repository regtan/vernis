import { env, exports } from "cloudflare:workers";
import {
  apiErrorSchema,
  type Comment,
  type CreatedInvitation,
  commentSchema,
  pageSchema,
  reactionSummarySchema,
  sharedWorkSchema,
} from "@vernis/shared";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import {
  cookieOf,
  createUser,
  login,
  nextIp,
  origin,
  PASSWORD,
  send,
} from "./auth/test-auth";
import { migrateDb, resetDb } from "./db/test-db";
import { createApp } from "./routes/api";
import {
  clearWorks,
  createWork,
  form,
  sharedPath,
  storedKeys,
  upload,
  WORKS,
} from "./routes/test-works";
import { readMailLog } from "./services/mailer";
import { leakedNames } from "./test-security";

const BOB_PASSWORD = "bob-password-1234";
const INVITATIONS = "/api/v1/invitations";
const levels = ["log", "info", "warn", "error", "debug"] as const;
let logs: () => unknown[];
let s: Awaited<ReturnType<typeof prepare>>;

async function clearMails() {
  const { objects } = await env.MAIL_LOG.list();
  await Promise.all(objects.map(({ key }) => env.MAIL_LOG.delete(key)));
}
const mails = () => readMailLog(env.MAIL_LOG);

/** aliceの作品と招待、ゲストのコメント、aliceのリアクションを用意する */
async function prepare() {
  const alice = await createUser("alice");
  const bob = await createUser("bob", BOB_PASSWORD);
  const owner = (await login("alice")).cookie;
  const other = (await login("bob", BOB_PASSWORD)).cookie;
  const work = await createWork(owner);
  await upload(owner, form("<p>2"), `${WORKS}/${work.id}/versions`);
  const invitation = await (
    await send(INVITATIONS, undefined, { cookie: owner, method: "POST" })
  ).json<CreatedInvitation>();
  const shared = sharedPath(work);
  const posted = await send(`${shared}/comments`, {
    body: "感想",
    versionNo: 1,
    guestName: "ゲストA",
  });
  await send(`${shared}/reactions/like`, undefined, {
    cookie: owner,
    method: "PUT",
  });
  return {
    alice,
    bob,
    owner,
    other,
    work,
    invitation,
    shared,
    guest: cookieOf(posted),
    comment: await posted.json<Comment>(),
  };
}

beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  await clearWorks();
  await clearMails();
  const spies = levels.map((level) =>
    vi.spyOn(console, level).mockImplementation(() => {}),
  );
  logs = () => spies.flatMap((spy) => spy.mock.calls);
  s = await prepare();
  await vi.waitFor(async () => expect(await mails()).toHaveLength(2));
  await clearMails();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** 回数制限の記録を除く、すべての保存データと送信したメール */
async function snapshot() {
  const tables = [
    "user",
    "account",
    "session",
    "verification",
    "invitation",
    "work",
    "work_version",
    "comment",
    "reaction",
  ];
  const rows = await env.DB.batch(
    tables.map((table) =>
      env.DB.prepare(`SELECT * FROM "${table}" ORDER BY 1, 2`),
    ),
  );
  return {
    rows: rows.map(({ results }) => results),
    files: await storedKeys(),
    mails: await mails(),
  };
}
type Snapshot = Awaited<ReturnType<typeof snapshot>>;

interface Request {
  path: string;
  body?: object;
}
/** Originを省くこともできるよう、共通の補助関数を通さずに送る */
function request(
  method: string,
  { path, body }: Request,
  cookie: string,
  from: string | null = origin,
) {
  const headers = new Headers({ "CF-Connecting-IP": nextIp() });
  if (from !== null) headers.set("Origin", from);
  if (cookie) headers.set("Cookie", cookie);
  if (body && !(body instanceof FormData))
    headers.set("Content-Type", "application/json");
  return exports.default.fetch(origin + path, {
    method,
    headers,
    redirect: "manual",
    body: body instanceof FormData ? body : body && JSON.stringify(body),
  });
}
const foreignOrigins = [
  null,
  "null",
  "https://evil.example",
  env.CONTENT_ORIGIN,
  `${origin}.evil.example`,
  origin.replace("http:", "https:"),
];

interface Operation {
  method: "POST" | "PATCH" | "PUT" | "DELETE";
  /** 登録されている経路。漏れがないことの確認に使う */
  route: string;
  request: () => Request;
  /** 正規に操作できる人。省略すると作品の投稿者 */
  as?: () => string;
  ok: number;
  /** 拒否、または何も変えないときの応答。変更を許す場合は理由を書く */
  anonymous: number | string;
  other: number | string;
}
const work = () => `${WORKS}/${s.work.id}`;
const operations: Operation[] = [
  {
    method: "POST",
    route: "/api/v1/signup",
    request: () => ({
      path: "/api/v1/signup",
      body: {
        invitationCode: s.invitation.code,
        username: "carol",
        password: PASSWORD,
        displayName: "キャロル",
        email: "carol@example.com",
      },
    }),
    as: () => "",
    ok: 201,
    anonymous: "有効な招待コードがあれば、誰でも登録できる",
    other: "所有者のいる対象を持たない",
  },
  {
    method: "POST",
    route: INVITATIONS,
    request: () => ({ path: INVITATIONS }),
    ok: 201,
    anonymous: 401,
    other: "本人の招待コードを発行する",
  },
  {
    method: "DELETE",
    route: `${INVITATIONS}/:id`,
    request: () => ({ path: `${INVITATIONS}/${s.invitation.id}` }),
    ok: 204,
    anonymous: 401,
    other: 404,
  },
  {
    method: "POST",
    route: WORKS,
    request: () => ({ path: WORKS, body: form("<p>新しい作品") }),
    ok: 201,
    anonymous: 401,
    other: "本人の作品を作る",
  },
  {
    method: "PATCH",
    route: `${WORKS}/:id`,
    request: () => ({ path: work(), body: { title: "改題" } }),
    ok: 200,
    anonymous: 401,
    other: 404,
  },
  {
    method: "DELETE",
    route: `${WORKS}/:id`,
    request: () => ({ path: work() }),
    ok: 204,
    anonymous: 401,
    other: 404,
  },
  {
    method: "POST",
    route: `${WORKS}/:id/versions`,
    request: () => ({ path: `${work()}/versions`, body: form("<p>3") }),
    ok: 201,
    anonymous: 401,
    other: 404,
  },
  {
    method: "DELETE",
    route: `${WORKS}/:id/versions/:versionNo`,
    request: () => ({ path: `${work()}/versions/1` }),
    ok: 204,
    anonymous: 401,
    other: 404,
  },
  {
    method: "POST",
    route: "/api/v1/shared/:shareId/comments",
    request: () => ({
      path: `${s.shared}/comments`,
      body: { body: "2件目", versionNo: 1, guestName: "ゲストB" },
    }),
    ok: 201,
    anonymous: "ゲストも投稿できる",
    other: "作品を見られる人は誰でも投稿できる",
  },
  {
    method: "DELETE",
    route: "/api/v1/shared/:shareId/comments/:commentId",
    request: () => ({ path: `${s.shared}/comments/${s.comment.id}` }),
    as: () => s.guest,
    ok: 204,
    anonymous: 404,
    other: 404,
  },
  {
    method: "PUT",
    route: "/api/v1/shared/:shareId/reactions/:key",
    request: () => ({ path: `${s.shared}/reactions/fire` }),
    ok: 200,
    anonymous: "ゲストも付けられる",
    other: "本人のリアクションを付ける",
  },
  {
    method: "DELETE",
    route: "/api/v1/shared/:shareId/reactions/:key",
    request: () => ({ path: `${s.shared}/reactions/like` }),
    ok: 200,
    // 取り消すのは本人の分だけ。付けていなければ何も変わらない
    anonymous: 200,
    other: 200,
  },
];

test("変更する経路が、すべて検査表にある", () => {
  const registered = createApp()
    .routes.filter(({ method }) =>
      ["POST", "PATCH", "PUT", "DELETE"].includes(method),
    )
    // 番号の形式を絞る正規表現を除く
    .map(({ method, path }) => `${method} ${path.replace(/\{.*\}$/, "")}`);
  const listed = operations.map(({ method, route }) => `${method} ${route}`);
  expect([...new Set(registered)].sort()).toEqual([...listed].sort());
});

test.each(operations)(
  "TC-17-E04 $method $route は、送信元と権限を確かめる",
  async (operation) => {
    const { method, ok, as = () => s.owner } = operation;
    const before = await snapshot();
    for (const from of foreignOrigins) {
      const response = await request(method, operation.request(), as(), from);
      expect(response.status, `Origin: ${from}`).toBe(403);
      expect(apiErrorSchema.parse(await response.json()).error.code).toBe(
        "FORBIDDEN_ORIGIN",
      );
    }
    for (const [cookie, expected] of [
      ["", operation.anonymous],
      [s.other, operation.other],
    ] as const) {
      if (typeof expected === "string") continue;
      const response = await request(method, operation.request(), cookie);
      expect(response.status).toBe(expected);
    }
    expect(await snapshot()).toEqual(before);
    // 同じ要求が、正規の人からなら通ることを確かめる
    const allowed = await request(method, operation.request(), as());
    expect(allowed.status).toBe(ok);
    expect(await snapshot()).not.toEqual(before);
  },
);

const verify = async (cookie: string) => {
  await request(
    "POST",
    {
      path: "/api/auth/send-verification-email",
      body: { email: "alice@example.com" },
    },
    cookie,
  );
  await vi.waitFor(async () => expect(await mails()).toHaveLength(1));
  const link = (await mails())[0].text.match(/^http.*$/m)?.[0] ?? "";
  return link.slice(origin.length);
};
const resetToken = async () => {
  await env.DB.prepare("UPDATE user SET email_verified = 1").run();
  await request(
    "POST",
    {
      path: "/api/auth/request-password-reset",
      body: { email: "alice@example.com" },
    },
    "",
  );
  await vi.waitFor(async () => expect(await mails()).toHaveLength(1));
  const token = (await mails())[0].text.match(/#token=(\S+)/)?.[1];
  await clearMails();
  return token;
};

interface AuthOperation {
  path: string;
  body: () => Promise<object> | object;
  /** 正規の要求で変わる前に、何も変えずに拒否される要求 */
  rejected: [
    reason: string,
    cookie: () => string,
    body: object,
    status: number,
  ][];
  as?: () => string;
}
const signIn = { username: "alice", password: PASSWORD };
const authOperations: AuthOperation[] = [
  {
    path: "/sign-in/username",
    body: () => signIn,
    as: () => "",
    rejected: [
      [
        "誤ったパスワード",
        () => "",
        { ...signIn, password: "wrong-pass" },
        401,
      ],
      [
        "別人のセッションと誤ったパスワード",
        () => s.other,
        { ...signIn, password: BOB_PASSWORD },
        401,
      ],
    ],
  },
  {
    path: "/sign-out",
    body: () => ({}),
    rejected: [["セッションなし", () => "", {}, 200]],
  },
  {
    path: "/request-password-reset",
    body: async () => {
      await env.DB.prepare("UPDATE user SET email_verified = 1").run();
      return { email: "alice@example.com" };
    },
    as: () => "",
    rejected: [
      ["未登録の宛先", () => "", { email: "nobody@example.com" }, 200],
    ],
  },
  {
    path: "/reset-password",
    body: async () => ({
      token: await resetToken(),
      newPassword: "new-password-1",
    }),
    as: () => "",
    rejected: [
      ["トークンなし", () => s.owner, { newPassword: "new-password-1" }, 400],
      [
        "不正なトークン",
        () => s.other,
        { token: "unknown", newPassword: "new-password-1" },
        400,
      ],
    ],
  },
  {
    path: "/change-password",
    body: () => ({ currentPassword: PASSWORD, newPassword: "new-password-1" }),
    rejected: [
      [
        "セッションなし",
        () => "",
        { currentPassword: PASSWORD, newPassword: "new-password-1" },
        401,
      ],
      [
        "別人のセッションとaliceのパスワード",
        () => s.other,
        { currentPassword: PASSWORD, newPassword: "new-password-1" },
        400,
      ],
    ],
  },
  {
    path: "/change-email",
    body: () => ({ currentPassword: PASSWORD, newEmail: "new@example.com" }),
    rejected: [
      [
        "別人のパスワード",
        () => s.other,
        { currentPassword: PASSWORD, newEmail: "new@example.com" },
        400,
      ],
      ["セッションなし", () => "", { newEmail: "new@example.com" }, 401],
    ],
  },
  {
    path: "/send-verification-email",
    body: () => ({ email: "alice@example.com" }),
    rejected: [
      ["別人のセッション", () => s.other, { email: "alice@example.com" }, 400],
      ["未登録の宛先", () => "", { email: "nobody@example.com" }, 200],
    ],
  },
];

test.each(authOperations)(
  "認証の $path は、送信元と本人の条件を確かめる",
  async ({ path, body, rejected, as = () => s.owner }) => {
    const call = (input: object, cookie: string, from?: string | null) =>
      request("POST", { path: `/api/auth${path}`, body: input }, cookie, from);
    const input = await body();
    const before = await snapshot();
    // Cookieがない初回のログインも、他のサイトからは始められない
    for (const from of foreignOrigins)
      for (const cookie of [s.owner, ""]) {
        const response = await call(input, cookie, from);
        expect(response.status, `Origin: ${from}`).toBe(403);
        expect(response.headers.getSetCookie()).toEqual([]);
      }
    for (const [reason, cookie, wrong, status] of rejected)
      expect((await call(wrong, cookie())).status, reason).toBe(status);
    expect(await snapshot()).toEqual(before);
    expect((await call(input, as())).status).toBe(200);
    await vi.waitFor(async () => expect(await snapshot()).not.toEqual(before));
  },
);

test("他のサイトのフォームから、攻撃者のアカウントでログインさせられない", async () => {
  const response = await exports.default.fetch(
    `${origin}/api/auth/sign-in/username`,
    {
      method: "POST",
      headers: {
        Origin: "https://evil.example",
        "CF-Connecting-IP": nextIp(),
      },
      body: new URLSearchParams(signIn),
    },
  );
  expect(response.headers.getSetCookie()).toEqual([]);
  expect(response.status).toBe(403);
});

test("本人の操作は、対象のアカウントだけを変える", async () => {
  const rowsOf = ({ rows }: Snapshot, userId: string) =>
    rows.slice(0, 3).map((table) =>
      table.filter((row) => {
        const { id, user_id } = row as { id: string; user_id?: string };
        return (user_id ?? id) === userId;
      }),
    );
  const before = rowsOf(await snapshot(), s.alice.id);
  const bobBefore = rowsOf(await snapshot(), s.bob.id);
  let cookie = s.other;
  for (const [path, body] of [
    [
      "/change-password",
      {
        currentPassword: BOB_PASSWORD,
        newPassword: "new-password-1",
      },
    ],
    [
      "/change-email",
      { currentPassword: "new-password-1", newEmail: "new@example.com" },
    ],
    ["/sign-out", {}],
  ] as const) {
    const response = await request(
      "POST",
      { path: `/api/auth${path}`, body },
      cookie,
    );
    expect(response.status).toBe(200);
    if (path === "/change-password") {
      cookie = cookieOf(response);
      expect(cookie).not.toBe(s.other);
    }
  }
  const after = await snapshot();
  expect(rowsOf(after, s.alice.id)).toEqual(before);
  expect(rowsOf(after, s.bob.id)).not.toEqual(bobBefore);
});

test("確認リンクは署名で判定し、開いた人のアカウントには影響しない", async () => {
  const link = await verify(s.owner);
  const before = await snapshot();
  const forged = link.replace(/token=[^&]+/, (value) => `${value}x`);
  expect(forged).not.toBe(link);
  await send(forged, undefined, { cookie: s.other });
  expect(await snapshot()).toEqual(before);
  await send(link, undefined, { cookie: s.other });
  const { results } = await env.DB.prepare(
    "SELECT username, email_verified FROM user ORDER BY username",
  ).all();
  expect(results).toEqual([
    { username: "alice", email_verified: 1 },
    { username: "bob", email_verified: 0 },
  ]);
});

/** 公開型にない項目が混ざると、一致しなくなる */
async function publicBody(schema: z.ZodType, response: Response) {
  const body = await response.json();
  expect(schema.parse(body)).toEqual(body);
  return body;
}

test("閲覧者への応答に、連絡先や本人の識別子を含めない", async () => {
  const page = pageSchema(commentSchema);
  const summary = z.array(reactionSummarySchema);
  await env.DB.batch(
    Array.from({ length: 50 }, (_, i) =>
      env.DB.prepare(
        "INSERT INTO comment VALUES (?, ?, 1, ?, NULL, '投稿者', '投稿者の感想', ?)",
      ).bind(crypto.randomUUID(), s.work.id, s.alice.id, Date.now() + i),
    ),
  );
  const { guest_hash } =
    (await env.DB.prepare(
      "SELECT guest_hash FROM comment WHERE guest_hash IS NOT NULL",
    ).first<{ guest_hash: string }>()) ?? {};
  expect(guest_hash).toBeTruthy();
  const get = (path: string) => send(s.shared + path);
  const first = await publicBody(page, await get("/comments"));
  const { nextCursor } = first as { nextCursor: string };
  expect(nextCursor).toBeTruthy();
  const comment = { body: "感想", versionNo: 1, guestName: "ゲストC" };
  const bodies = [
    first,
    await publicBody(sharedWorkSchema, await get("")),
    await publicBody(
      page,
      await get(`/comments?cursor=${encodeURIComponent(nextCursor)}`),
    ),
    await publicBody(
      commentSchema,
      await send(`${s.shared}/comments`, comment),
    ),
    await publicBody(summary, await get("/reactions")),
    await publicBody(
      summary,
      await send(`${s.shared}/reactions/like`, undefined, { method: "PUT" }),
    ),
    await publicBody(
      summary,
      await send(`${s.shared}/reactions/like`, undefined, { method: "DELETE" }),
    ),
    await publicBody(
      apiErrorSchema,
      await send(`${s.shared}/comments`, { ...comment, body: "" }),
    ),
    await publicBody(
      apiErrorSchema,
      await send(`${s.shared}/comments/${s.comment.id}`, undefined, {
        method: "DELETE",
      }),
    ),
    await publicBody(apiErrorSchema, await send("/api/v1/shared/unknown")),
  ];
  expect(
    leakedNames([bodies, atob(nextCursor)], {
      投稿者のメールアドレス: s.alice.email,
      投稿者の利用者ID: s.alice.id,
      投稿者のログインID: '"alice"',
      作品のID: s.work.id,
      ゲストの識別子: s.guest.split("=")[1],
      ゲストの識別子のハッシュ: guest_hash as string,
    }),
  ).toEqual([]);
});

test("成功と失敗のどちらのログにも、秘密や本文を残さない", async () => {
  const token = (await resetToken()) as string;
  const secrets = {
    パスワード: PASSWORD,
    新しいパスワード: "secret-new-password",
    招待コード: s.invitation.code,
    再設定トークン: token,
    メールアドレス: "secret-mail@example.com",
    コメントの本文: "秘密の感想",
    作品の本文: "秘密の作品",
    作品のタイトル: "秘密の題名",
    セッション: s.owner.split("=")[1],
    ゲストの識別子: s.guest.split("=")[1],
  };
  const signup = {
    invitationCode: secrets.招待コード,
    username: "carol",
    password: secrets.パスワード,
    displayName: "キャロル",
    email: secrets.メールアドレス,
  };
  const reset = { token, newPassword: secrets.新しいパスワード };
  const comment = { body: secrets.コメントの本文, versionNo: 1 };
  const run = async () => {
    await send("/api/v1/signup", signup);
    await send("/api/v1/signup", { ...signup, displayName: "" });
    await send(`${s.shared}/comments`, comment);
    await send(
      `${s.shared}/comments`,
      { ...comment, guestName: "ゲスト" },
      { cookie: s.guest },
    );
    await upload(
      s.owner,
      form(`<p>${secrets.作品の本文}`, { title: secrets.作品のタイトル }),
    );
    await upload(s.owner, form(secrets.作品の本文, { name: "秘密の題名.txt" }));
    await send("/api/auth/reset-password", reset);
    await login("alice", secrets.新しいパスワード);
    await login("alice", secrets.パスワード);
  };
  await run();
  await run();
  // 障害で例外の原文が残る場合も確かめる
  const broken = ["user", "comment", "work", "verification", "session"];
  for (const table of broken)
    await env.DB.exec(`ALTER TABLE "${table}" RENAME TO "${table}_broken"`);
  try {
    await run();
  } finally {
    for (const table of broken)
      await env.DB.exec(`ALTER TABLE "${table}_broken" RENAME TO "${table}"`);
  }
  expect(logs().length).toBeGreaterThan(5);
  expect(leakedNames(logs(), secrets)).toEqual([]);
});

test("TC-17-03 推測されると困る値は、暗号論的な乱数だけから決まる", async () => {
  await env.DB.prepare("UPDATE user SET email_verified = 1").run();
  // 乱数源を差し替えて、出力がその値だけで決まることを確かめる
  const random = crypto.getRandomValues.bind(crypto);
  let seed = 0;
  let offset = 0;
  const source = vi
    .spyOn(crypto, "getRandomValues")
    .mockImplementation((array) => {
      if (array instanceof Uint8Array) {
        if (array.length === 20) array.fill(seed + offset++);
        else if (array.length === 48) array.fill(seed);
        else return random(array) as never;
        return array as never;
      }
      return random(array);
    });
  const key = (byte: number) =>
    btoa(String.fromCharCode(...new Array(20).fill(byte)))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "");
  for (const byte of [1, 5]) {
    seed = byte;
    offset = 0;
    const created = await createWork(s.owner);
    const shareId = created.shareUrl.split("/").at(-1);
    const stored = await env.DB.prepare(
      "SELECT content_key FROM work_version WHERE work_id = ?",
    )
      .bind(created.id)
      .first<string>("content_key");
    expect(shareId).toBe(key(byte));
    expect(stored).toBe(key(byte + 1));
    expect(stored).not.toBe(shareId);

    const issue = async () =>
      (
        await send(INVITATIONS, undefined, { cookie: s.owner, method: "POST" })
      ).json<CreatedInvitation>();
    offset = 0;
    const { code } = await issue();
    expect(code.replaceAll("-", "")).toBe(String(byte).repeat(20));
    expect(new Set(code.replaceAll("-", "")).size).toBe(1);
    expect(code.replaceAll("-", "")).toHaveLength(20);

    await clearMails();
    await send("/api/auth/request-password-reset", {
      email: "alice@example.com",
    });
    await vi.waitFor(async () => expect(await mails()).toHaveLength(1));
    const token = (await mails())[0].text.match(/#token=(\S+)/)?.[1] ?? "";
    expect(token).toMatch(/^([a-zA-Z0-9])\1{23}$/);
    expect(token).toBe(String.fromCharCode(97 + byte).repeat(24));
  }
  source.mockRestore();
});

const secureOrigin = "https://app.example";
const secureEnv = { ...env, APP_ORIGIN: secureOrigin };

test.each(["GET", "HEAD"])(
  "HTTPの%sは本体の同じパスとクエリへ移す",
  async (method) => {
    const path = "/api/missing?q=a%2Fb&q=2";
    const response = await createApp().request(
      `http://other.example${path}`,
      { method },
      secureEnv,
    );
    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe(secureOrigin + path);
    expect(response.headers.has("Strict-Transport-Security")).toBe(false);
  },
);

test("二重スラッシュで始まるパスでも本体に移す", async () => {
  const response = await createApp().request(
    "http://app.example//evil.example/path",
    {},
    secureEnv,
  );
  expect(response.status).toBe(308);
  expect(response.headers.get("Location")).toBe(
    `${secureOrigin}//evil.example/path`,
  );
});

test("HTTPのPOSTは本文を読まずに拒否し、DBを変更しない", async () => {
  const before = await snapshot();
  const request = new Request(`http://app.example${s.shared}/comments`, {
    method: "POST",
    headers: { Origin: secureOrigin, "Content-Type": "application/json" },
    body: JSON.stringify({ body: "感想", versionNo: 1, guestName: "ゲストB" }),
  });
  const response = await createApp().fetch(request, secureEnv);
  expect(response.status).toBe(403);
  expect(response.headers.has("Location")).toBe(false);
  expect(request.bodyUsed).toBe(false);
  expect(await snapshot()).toEqual(before);
});

test("本体がHTTPSならHTTPSのエラー応答にもHSTSを付ける", async () => {
  const response = await createApp().request(
    `${secureOrigin}/api/missing`,
    {},
    secureEnv,
  );
  expect(response.status).toBe(404);
  expect(response.headers.get("Strict-Transport-Security")).toBe(
    "max-age=2592000",
  );
});

test.each(["http", "https"])(
  "本体がHTTPなら%sでも転送せずHSTSを付けない",
  async (protocol) => {
    const response = await createApp().request(
      `${protocol}://localhost/api/missing`,
      {},
      {
        ...env,
        APP_ORIGIN: "http://localhost",
      },
    );
    expect(response.status).toBe(404);
    expect(response.headers.has("Location")).toBe(false);
    expect(response.headers.has("Strict-Transport-Security")).toBe(false);
  },
);
