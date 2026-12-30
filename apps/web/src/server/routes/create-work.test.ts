import { afterEach, expect, test, vi } from "vitest";
import { randomKey } from "../services/upload";

afterEach(() => {
  vi.restoreAllMocks();
});

test("URLに使う値は、呼ぶたびに160ビットの暗号論的乱数から作る", () => {
  const random = vi.spyOn(crypto, "getRandomValues");
  const keys = [randomKey(), randomKey()];
  expect(random).toHaveBeenCalledTimes(2);
  for (const [i, key] of keys.entries()) {
    expect(key).toMatch(/^[A-Za-z0-9_-]{27}$/);
    const source = random.mock.calls[i][0] as Uint8Array;
    expect(source.byteLength).toBe(20);
    expect(Buffer.from(key, "base64url")).toEqual(Buffer.from(source));
  }
  expect(keys[0]).not.toBe(keys[1]);
});
