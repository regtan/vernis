import { expect, test } from "vitest";
import { isValidUsername } from "./config";

test("IDは3〜30文字の英数字・ハイフン・下線だけを通す", () => {
  for (const id of ["a-_", "A1_", "a".repeat(30), "a-b_C9".padEnd(30, "z")])
    expect(isValidUsername(id)).toBe(true);
  for (const id of ["ab", "a".repeat(31), "a.b", "ａｂｃ", "a b", "abc\n"])
    expect(isValidUsername(id)).toBe(false);
});
