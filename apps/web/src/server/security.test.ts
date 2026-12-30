import { expect, test } from "vitest";
import { leakedNames } from "./test-security";

const secrets = { パスワード: "dummy pass", トークン: "dummy-token" };

test("入れ子やエラーに混ざった秘密を見つけ、名前だけを返す", () => {
  const cyclic: Record<string, unknown> = { route: "/api" };
  cyclic.self = cyclic;
  for (const safe of [
    cyclic,
    [{ route: "/api/v1/signup", status: 400, code: "VALIDATION_ERROR" }],
    [undefined, null, 1],
  ])
    expect(leakedNames(safe, secrets)).toEqual([]);
  for (const [leaked, name] of [
    [[{ a: [{ b: "x dummy pass y" }] }], "パスワード"],
    [new Error("失敗", { cause: new Error("dummy-token") }), "トークン"],
    [{ "dummy-token": 1 }, "トークン"],
    [new Map([["body", { url: "?q=dummy%20pass" }]]), "パスワード"],
  ] as const) {
    const names = leakedNames(leaked, secrets);
    expect(names).toEqual([name]);
    expect(names.join()).not.toMatch(/dummy/);
  }
});
