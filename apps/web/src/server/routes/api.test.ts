import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import local from "../../../local.json" with { type: "json" };
import { Conflict, RateLimited } from "../errors";
import { validate } from "../validate";
import { createApp } from "./api";

const bindings = {
  ...local.vars,
  FEEDBACK_LIMITER: { limit: async () => ({ success: true }) },
};

const path = "/api/v1/shared/private-token";
const origin = local.vars.APP_ORIGIN;
afterEach(() => {
  vi.restoreAllMocks();
});
test.each(["POST", "PUT", "PATCH", "DELETE"])(
  "%s は入力処理前にOriginを検査",
  async (method) => {
    const handler = vi.fn(() => new Response(null, { status: 204 }));
    const app = createApp().all("/api/v1/shared/:id", handler);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const value of [
      undefined,
      "null",
      `${origin}.example.com`,
      `${origin}/`,
      origin,
    ]) {
      const res = await app.request(
        path,
        { method, headers: value ? { Origin: value } : {} },
        bindings,
      );
      expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
      expect(res.headers.has("Access-Control-Allow-Origin")).toBe(false);
      if (value === origin) {
        expect(res.status).toBe(204);
        expect(handler).toHaveBeenCalledOnce();
      } else {
        expect(res.status).toBe(403);
        expect((await res.json<{ error: { code: string } }>()).error.code).toBe(
          "FORBIDDEN_ORIGIN",
        );
        expect(handler).not.toHaveBeenCalled();
      }
    }
    expect(JSON.stringify(log.mock.calls)).not.toContain("private-token");
  },
);
test("例外と入力値を応答・ログに含めない", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const app = createApp().post("/api/v1/shared/:id", async (c) => {
    const input = await c.req.json<{ mode: string; password: string }>();
    if (input.mode === "conflict") throw new Conflict("LAST_VERSION");
    if (input.mode === "rate") throw new RateLimited(30);
    if (input.mode === "unknown") throw new Error(input.password);
    return c.json(
      z
        .object({ password: z.string().min(100), email: z.email() })
        .parse(input),
    );
  });
  for (const [mode, status, code] of [
    ["invalid", 400, "VALIDATION_ERROR"],
    ["unknown", 500, "INTERNAL_ERROR"],
    ["rate", 429, "RATE_LIMITED"],
    ["conflict", 409, "LAST_VERSION"],
  ] as const) {
    const res = await app.request(
      `${path}?token=private-query`,
      {
        method: "POST",
        headers: {
          origin,
          cookie: "id=private-cookie",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          mode,
          password: "private-password",
          email: "private-@@",
        }),
      },
      bindings,
    );
    expect(res.status).toBe(status);
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(res.headers.has("Access-Control-Allow-Origin")).toBe(false);
    const body = await res.text();
    expect(body).not.toContain("private-");
    const { error } = JSON.parse(body);
    expect(error.code).toBe(code);
    if (status === 400)
      expect(Object.keys(error.fields).sort()).toEqual(["email", "password"]);
    if (status === 429) expect(res.headers.get("Retry-After")).toBe("30");
    expect(log).toHaveBeenLastCalledWith({
      route: "/api/v1/shared/:id",
      status,
      code,
    });
  }
  expect(JSON.stringify(log.mock.calls)).not.toContain("private-");
});
test("プリフライトと未定義APIを許可しない", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const app = createApp();
  for (const method of ["GET", "OPTIONS"]) {
    const res = await app.request(
      "/api/v1/undefined",
      { method, headers: { origin } },
      bindings,
    );
    expect(res.status).toBe(404);
    expect(res.headers.has("Access-Control-Allow-Origin")).toBe(false);
    expect(await res.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  }
});
test("壊れたJSONと型の違反を400にし、入力値を返さない", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const handler = vi.fn();
  const app = createApp().post(
    "/api/v1/sample",
    validate("json", z.object({ title: z.string() })),
    (c) => {
      handler(c.req.valid("json"));
      return c.body(null, 204);
    },
  );
  const send = (body: string) =>
    app.request(
      "/api/v1/sample",
      {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body,
      },
      bindings,
    );
  const broken = await send('{"title":"private-');
  expect(broken.status).toBe(400);
  const text = await broken.text();
  expect(text).not.toContain("private-");
  expect(JSON.parse(text).error.code).toBe("VALIDATION_ERROR");
  const invalid = await send('{"title":1}');
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({
    error: { code: "VALIDATION_ERROR", fields: { title: expect.any(String) } },
  });
  expect(handler).not.toHaveBeenCalled();
  expect((await send('{"title":"題名"}')).status).toBe(204);
  expect(handler).toHaveBeenCalledWith({ title: "題名" });
});
