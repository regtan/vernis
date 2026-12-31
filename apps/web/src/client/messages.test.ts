import { errorCodeSchema } from "@vernis/shared";
import { afterEach, expect, test, vi } from "vitest";
import {
  ApiFailure,
  AuthFailure,
  authPost,
  ConnectionFailure,
  requestVoid,
} from "./api";
import { errorMessage } from "./messages";

afterEach(() => {
  vi.unstubAllGlobals();
});
const reply = (body: string, status: number, headers = {}) =>
  vi.stubGlobal("fetch", async () => new Response(body, { status, headers }));
const api = (code: string) => JSON.stringify({ error: { code, message: "x" } });
const shown = (run: () => Promise<unknown>) =>
  run().then(() => "成功", errorMessage);
const japanese = /^[^a-z]*[ぁ-んァ-ヶ一-龠][^a-z]*。$/;

test("すべての失敗を、日本語の案内に変える", () => {
  for (const code of errorCodeSchema.options) {
    const message = errorMessage(new ApiFailure(400, code));
    if (code === "LAST_VERSION")
      expect(message).toBe(
        "最後のrevは削除できません。公開をやめるには、Dropを削除してください。",
      );
    else if (code === "VERSION_LIMIT")
      expect(message).toBe(
        "revが上限の20個に達しています。不要なrevを削除してから追加してください。",
      );
    else if (code === "VERSION_DELETED")
      expect(message).toBe(
        "このrevは削除されました。最新のrevを表示してください。",
      );
    else expect(message).toMatch(japanese);
  }
  for (const code of ["INVALID_PASSWORD", "INVALID_USERNAME", "UNKNOWN_CODE"])
    expect(errorMessage(new AuthFailure(400, code))).toMatch(japanese);
  for (const error of [new ConnectionFailure(), new Error("raw"), null])
    expect(errorMessage(error)).toMatch(japanese);
});

test("サーバーの障害と通信の切断を、認証でも独自APIでも区別する", async () => {
  for (const run of [
    () => authPost("/sign-out"),
    () => requestVoid("/api/v1/x", { method: "POST" }, 201),
  ]) {
    reply(api("INTERNAL_ERROR"), 500);
    expect(await shown(run)).toBe(
      "処理できませんでした。時間をおいて再度お試しください。",
    );
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("failed")));
    expect(await shown(run)).toBe(
      "通信できませんでした。接続を確認して、再度お試しください。",
    );
  }
});

test("回数制限では、認証でも待つ秒数を案内する", async () => {
  reply('{"message":"Too many requests"}', 429, { "Retry-After": "42" });
  expect(await shown(() => authPost("/sign-in/username"))).toContain("42秒");
});
