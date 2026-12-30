import { expect, test } from "vitest";
import {
  commentBodySchema,
  displayNameSchema,
  guestNameSchema,
  passwordSchema,
  titleSchema,
  usernameSchema,
} from "./index";

test("TC-20-B02 コメントは1〜1000文字で途中の改行を残す", () => {
  for (const n of [1, 1000, 1001]) {
    expect(commentBodySchema.safeParse("文".repeat(n)).success).toBe(n <= 1000);
  }
  expect(commentBodySchema.parse("　前\n後 ")).toBe("前\n後");
});

test("TC-20-B03 ゲスト名は1〜30文字", () => {
  for (const n of [1, 30, 31]) {
    expect(guestNameSchema.safeParse("名".repeat(n)).success).toBe(n <= 30);
  }
});

test("TC-20-B04 名前と本文は空白だけなら拒否する", () => {
  for (const blank of [" ", "　", " 　 ", "\u0085", "\uFEFF"]) {
    for (const schema of [
      guestNameSchema,
      displayNameSchema,
      commentBodySchema,
    ]) {
      expect(schema.safeParse(blank).success).toBe(false);
    }
  }
});

test("上限文字数の前後にあるNEXT LINEは除き、本文中では残す", () => {
  for (const [schema, value] of [
    [guestNameSchema, "名".repeat(30)],
    [displayNameSchema, "😀".repeat(30)],
    [commentBodySchema, "文".repeat(1000)],
    [titleSchema, "題".repeat(100)],
    [usernameSchema, "a".repeat(30)],
  ] as const) {
    expect(schema.parse(`\u0085${value}\u0085`)).toBe(value);
  }
  expect(commentBodySchema.parse("前\u0085後")).toBe("前\u0085後");
});

test("TC-01-B01 IDは半角英数字と下線・ハイフンの3〜30文字", () => {
  for (const n of [2, 3, 30, 31]) {
    expect(usernameSchema.safeParse("A".repeat(n)).success).toBe(
      n === 3 || n === 30,
    );
  }
  for (const id of ["日本語", "a.b", "Kab"]) {
    expect(usernameSchema.safeParse(id).success).toBe(false);
  }
  expect(usernameSchema.parse("　A_9-Z ")).toBe("a_9-z");
});

test("TC-01-B02 パスワードは空白込みで8〜128コードポイント", () => {
  for (const n of [7, 8, 128, 129]) {
    expect(passwordSchema.safeParse("😀".repeat(n)).success).toBe(
      n === 8 || n === 128,
    );
  }
  for (const value of [" 123456　", " ".repeat(8), "\u0085123456\u0085"]) {
    expect(passwordSchema.parse(value)).toBe(value);
  }
  expect(passwordSchema.safeParse(" ".repeat(129)).success).toBe(false);
});

test("TC-01-B03 表示名は1〜30文字", () => {
  for (const n of [0, 1, 30, 31]) {
    expect(displayNameSchema.safeParse("名".repeat(n)).success).toBe(
      n === 1 || n === 30,
    );
  }
});

test("TC-06-B01 タイトルは1〜100文字", () => {
  for (const n of [0, 1, 100, 101]) {
    expect(titleSchema.safeParse("題".repeat(n)).success).toBe(
      n === 1 || n === 100,
    );
  }
});

test("タイトル・投稿者名・本文は先頭・途中・末尾のNUL文字を拒否する", () => {
  for (const schema of [
    titleSchema,
    displayNameSchema,
    guestNameSchema,
    commentBodySchema,
  ]) {
    for (const value of ["\0作品", "作\0品", "作品\0"]) {
      expect(schema.safeParse(value).success).toBe(false);
    }
  }
});
