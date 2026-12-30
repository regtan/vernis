import { updateWorkRequestSchema } from "@vernis/shared";
import { expect, test } from "vitest";

test("タイトルは、空白だけと101文字を断り、100文字を通す", () => {
  const valid = (title: string) =>
    updateWorkRequestSchema.safeParse({ title }).success;
  expect(valid("　　")).toBe(false);
  expect(valid("文".repeat(100))).toBe(true);
  expect(valid("文".repeat(101))).toBe(false);
});
