import { afterEach, beforeEach, expect, test, vi } from "vitest";
import content, { type Env } from "./index";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});
const allowed = { objectKey: "保存先" };
const html = async () => ({
  arrayBuffer: async () => new TextEncoder().encode("作品の目印").buffer,
});
function setup(
  resolve: Env["CONTENT_RESOLVER"]["resolve"],
  get: () => Promise<unknown> = html,
) {
  const env = {
    APP_ORIGIN: "https://app.example.com",
    WORKS_BUCKET: { get: vi.fn(get) },
    CONTENT_RESOLVER: { resolve: vi.fn(resolve) },
  } as unknown as Env;
  const request = (path = "/v/key", method = "GET") =>
    content.fetch(
      new Request(`https://content.example.com${path}`, { method }),
      env,
    );
  return { env, request };
}

test("読んでいる間に許可が失われたら、読んだ本文を返さない", async () => {
  let calls = 0;
  const { env, request } = setup(async () => (calls++ === 0 ? allowed : null));
  const response = await request();
  expect(response.status).toBe(404);
  expect(await response.text()).not.toContain("目印");
  expect(env.WORKS_BUCKET.get).toHaveBeenCalledTimes(1);
});

test("許可がなければ、保存先に触れない", async () => {
  const { env, request } = setup(async () => null);
  expect((await request()).status).toBe(404);
  expect(env.WORKS_BUCKET.get).not.toHaveBeenCalled();
});

test("障害のときは本文も原因も返さず、キーを記録しない", async () => {
  const fail = () => Promise.reject(new Error("保存先 key"));
  for (const { request } of [
    setup(fail),
    setup(async () => allowed, fail),
    setup(
      async () => allowed,
      async () => ({ arrayBuffer: fail }),
    ),
  ]) {
    const response = await request();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.text()).not.toMatch(/目印|保存先/);
  }
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(
    /保存先|key/,
  );
});

test("版のGET以外は受け付けない", async () => {
  const { env, request } = setup(async () => allowed);
  for (const path of ["/", "/v/", "/v/a/b", "/v/a%2Fb", `/v/${"a".repeat(65)}`])
    expect((await request(path)).status).toBe(404);
  for (const method of ["POST", "HEAD", "DELETE"]) {
    const response = await request("/v/key", method);
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET");
  }
  expect(env.CONTENT_RESOLVER.resolve).not.toHaveBeenCalled();
});
