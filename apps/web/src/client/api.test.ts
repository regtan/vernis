import { errorCodeSchema } from "@vernis/shared";
import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { ApiFailure, ConnectionFailure, request, requestVoid } from "./api";
import { errorMessage, fieldErrors } from "./messages";

const schema = z.object({ title: z.string() });
const reply = (body: BodyInit | null, status = 200) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { status })),
  );
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error("失敗するはずの通信が成功した");
    },
    (error: unknown) => error,
  );
afterEach(() => {
  vi.unstubAllGlobals();
});

test("成功データを検証して返し、204は本文なしで完了する", async () => {
  reply('{"title":"題名","extra":1}');
  expect(
    await request("/api/v1/x", schema, { method: "POST", body: { a: 1 } }),
  ).toEqual({ title: "題名" });
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/x",
    expect.objectContaining({
      method: "POST",
      body: '{"a":1}',
      headers: { "Content-Type": "application/json" },
    }),
  );
  reply(null, 204);
  expect(
    await requestVoid("/api/v1/x", { method: "DELETE" }, 204),
  ).toBeUndefined();
});

test("FormDataは変換せず、Content-Typeをブラウザに任せる", async () => {
  reply(null, 204);
  const body = new FormData();
  await requestVoid("/api/v1/x", { method: "POST", body }, 204);
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/x",
    expect.objectContaining({ body, headers: undefined }),
  );
});

test("ApiErrorを項目の理由と案内に変換する", async () => {
  reply(
    '{"error":{"code":"VALIDATION_ERROR","message":"x","fields":{"title":"必須です"}}}',
    400,
  );
  const invalid = await failure(request("/api/v1/x", schema));
  expect(invalid).toBeInstanceOf(ApiFailure);
  expect(invalid).toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
  expect(fieldErrors(invalid)).toEqual({ title: "必須です" });
  reply('{"error":{"code":"RATE_LIMITED","message":"raw"}}', 429);
  const limited = await failure(request("/api/v1/x", schema));
  expect(errorMessage(limited)).toContain("しばらく待って");
  expect(fieldErrors(limited)).toEqual({});
});

test("解釈できない応答と通信断は、内容を出さずに再試行を案内する", async () => {
  for (const [body, status] of [
    ["<h1>Bad Gateway</h1>", 502],
    ['{"error":{"code":"UNKNOWN","message":"raw"}}', 500],
    ["<html>", 200],
    ['{"title":1}', 200],
  ] as const) {
    reply(body, status);
    const error = await failure(request("/api/v1/x", schema));
    expect(error).toBeInstanceOf(ConnectionFailure);
    expect(errorMessage(error)).toBe(
      "通信できませんでした。接続を確認して、再度お試しください。",
    );
  }
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("raw")));
  expect(await failure(request("/api/v1/x", schema))).toBeInstanceOf(
    ConnectionFailure,
  );
});

test("中断は通信の失敗として扱わない", async () => {
  const controller = new AbortController();
  controller.abort();
  const reason = new DOMException("aborted", "AbortError");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(reason));
  expect(
    await failure(request("/api/v1/x", schema, { signal: controller.signal })),
  ).toBe(reason);
});

test("すべてのエラーコードに日本語の案内がある", () => {
  for (const code of errorCodeSchema.options)
    expect(errorMessage(new ApiFailure(400, code))).toMatch(/[ぁ-ん]/);
});

test("削除と登録で想定外の200 HTMLを成功扱いしない", async () => {
  reply("<html></html>");
  await expect(
    requestVoid("/api/v1/x", { method: "DELETE" }, 204),
  ).rejects.toBeInstanceOf(ConnectionFailure);
  await expect(
    requestVoid("/api/v1/signup", { method: "POST" }, 201),
  ).rejects.toBeInstanceOf(ConnectionFailure);
});
