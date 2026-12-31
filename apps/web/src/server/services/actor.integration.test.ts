import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import {
  avoidLimitReset,
  cookieOf,
  createUser,
  login,
} from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";
import type { Env } from "../env";
import { handleError } from "../errors";
import { limitByIp } from "../rate-limit";
import { actorKey, issueGuest, readActor } from "./actor";

beforeAll(migrateDb);
beforeEach(resetDb);
const app = new Hono<{ Bindings: Env }>()
  .get("/", async (c) => c.json(await readActor(c)))
  .post("/", async (c) => {
    const actor = (await readActor(c)) ?? (await issueGuest(c));
    return c.json({ actor, key: actorKey(actor) });
  });
app.onError(handleError);
async function call(method: string, cookie = "", bindings: object = env) {
  const context = createExecutionContext();
  const response = await app.request(
    "/",
    { method, headers: { Cookie: cookie } },
    bindings,
    context,
  );
  await waitOnExecutionContext(context);
  return response;
}

test("閲覧では発行せず、最初の操作で発行した識別子を使い続ける", async () => {
  const visit = await call("GET");
  expect(await visit.json()).toBeNull();
  expect(visit.headers.has("Set-Cookie")).toBe(false);

  const first = await call("POST");
  const [header] = first.headers.getSetCookie();
  expect(header).toMatch(/^__Host-vernis_guest=[\w-]{27};/);
  for (const attribute of ["Path=/", "Secure", "HttpOnly", "SameSite=Lax"])
    expect(header).toContain(attribute);
  expect(header).not.toContain("Domain");
  const cookie = cookieOf(first);
  const text = await first.text();
  expect(text).not.toContain(cookie.split("=")[1]);
  const { actor, key } = JSON.parse(text);
  expect(actor).toEqual({
    kind: "guest",
    guestHash: expect.stringMatching(/^[0-9a-f]{64}$/),
  });
  expect(key).toBe(`g:${actor.guestHash}`);

  const second = await call("POST", cookie);
  expect(second.headers.has("Set-Cookie")).toBe(false);
  expect(await second.json()).toEqual({ actor, key });
  expect(await (await call("GET", cookie)).json()).toEqual(actor);
});

test("ログイン中は利用者だけとして扱う", async () => {
  const { id } = await createUser("alice");
  const guest = cookieOf(await call("POST"));
  const { cookie } = await login("alice");
  const response = await call("POST", `${guest}; ${cookie}`);
  expect(response.headers.has("Set-Cookie")).toBe(false);
  expect(await response.json()).toEqual({
    actor: { kind: "user", userId: id, name: "aliceの名前" },
    key: `u:${id}`,
  });
});

test("自分が発行した形でない識別子は使わない", async () => {
  for (const value of ["", "short", "a".repeat(28), `${"a".repeat(26)}%00`])
    expect(
      await (await call("GET", `__Host-vernis_guest=${value}`)).json(),
    ).toBeNull();
  expect(
    await (await call("GET", `vernis_guest=${"a".repeat(27)}`)).json(),
  ).toBeNull();
});

test("ログイン状態を照会できなければ、ゲストに切り替えず中断する", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { cookie } = await (async () => {
    await createUser("alice");
    return login("alice");
  })();
  const DB = {
    prepare: () => {
      throw new Error("障害");
    },
  };
  const response = await call("POST", cookie, { ...env, DB });
  expect(response.status).toBe(500);
  expect(response.headers.has("Set-Cookie")).toBe(false);
});

test("回数制限は1分60回に設定されている", async () => {
  await avoidLimitReset();
  const results = [];
  for (let i = 0; i < 61; i++)
    results.push(await env.FEEDBACK_LIMITER.limit({ key: "設定の確認" }));
  expect(results.filter(({ success }) => success)).toHaveLength(60);
  const limited = new Hono().get("/", async (c) => {
    await limitByIp(c, { limit: async () => ({ success: false }) });
    return c.body(null);
  });
  limited.onError(handleError);
  const response = await limited.request("/");
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("60");
}, 15_000);

test("IPv6は/64、IPv4射影アドレスはIPv4で集計する", async () => {
  const keys: string[] = [];
  const limited = new Hono().get("/", async (c) => {
    await limitByIp(c, {
      limit: async ({ key }) => {
        keys.push(key);
        return { success: true };
      },
    });
    return c.body(null);
  });
  for (const ip of [
    "2001:DB8:0:1::1",
    "2001:0db8:0:1:2:3:4:5",
    "2001:db8:0:2::1",
    "::FFFF:192.0.2.1",
    "::ffff:c000:201",
    "192.0.2.1",
  ])
    expect(
      (await limited.request("/", { headers: { "CF-Connecting-IP": ip } }))
        .status,
    ).toBe(200);
  expect(keys[0]).toBe(keys[1]);
  expect(keys[0]).not.toBe(keys[2]);
  expect(keys.slice(3)).toEqual(Array(3).fill("192.0.2.1"));
});
