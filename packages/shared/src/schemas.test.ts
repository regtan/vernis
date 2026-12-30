import { expect, test } from "vitest";
import {
  apiErrorSchema,
  createCommentRequestSchema,
  guestCommentRequestSchema,
  invitationPageSchema,
  optionalTitleSchema,
  REACTIONS,
  reactionKeySchema,
  signupRequestSchema,
} from "./index";

const comment = { body: "本文", versionNo: 1 };

test("TC-01-B03 TC-20-B03 登録とゲストコメントで同じ名前の上限を使う", () => {
  const signup = {
    invitationCode: "invite",
    username: "Test",
    password: " 123456　",
    email: "test@example.com",
  };
  const name = "😀".repeat(30);
  const padded = `　${name}　`;
  expect(signupRequestSchema.parse({ ...signup, displayName: padded })).toEqual(
    { ...signup, username: "test", displayName: name },
  );
  expect(
    guestCommentRequestSchema.parse({ ...comment, guestName: padded }),
  ).toEqual({ ...comment, guestName: name });
  const long = `　${name}😀　`;
  expect(
    signupRequestSchema
      .safeParse({ ...signup, displayName: long })
      .error?.issues.map((i) => i.path),
  ).toEqual([["displayName"]]);
  expect(
    guestCommentRequestSchema
      .safeParse({ ...comment, guestName: long })
      .error?.issues.map((i) => i.path),
  ).toEqual([["guestName"]]);
});

test("TC-20-B04 ゲストだけ名前が必須で、空白の項目を特定できる", () => {
  expect(createCommentRequestSchema.parse(comment)).toEqual(comment);
  expect(
    guestCommentRequestSchema.safeParse(comment).error?.issues[0].path,
  ).toEqual(["guestName"]);
  for (const field of ["body", "guestName"]) {
    for (const blank of [" ", "　", " 　"]) {
      expect(
        guestCommentRequestSchema
          .safeParse({ ...comment, guestName: "名前", [field]: blank })
          .error?.issues.map((i) => i.path),
      ).toEqual([[field]]);
    }
  }
});

test("TC-06-B01 タイトルは省略できるが空欄は拒否する", () => {
  expect(optionalTitleSchema.safeParse(undefined).success).toBe(true);
  for (const value of ["", "　", null])
    expect(optionalTitleSchema.safeParse(value).success).toBe(false);
});

test("招待一覧には発行時のコードを含めない", () => {
  const invitation = {
    id: "1",
    codeHint: "末尾",
    status: "unused",
    createdAt: "2026-12-01T00:00:00Z",
    expiresAt: "2026-12-31T00:00:00Z",
  };
  expect(
    invitationPageSchema.parse({
      available: 4,
      items: [{ ...invitation, code: "sample" }],
      nextCursor: null,
    }),
  ).toEqual({ items: [invitation], nextCursor: null, available: 4 });
});

test("リアクションは定義済みの6キーだけを受け付ける", () => {
  expect(Object.keys(REACTIONS)).toHaveLength(6);
  for (const key of Object.keys(REACTIONS))
    expect(reactionKeySchema.parse(key)).toBe(key);
  expect(reactionKeySchema.safeParse("unknown").success).toBe(false);
});

test("共通エラーは全16種類のコードと項目別メッセージを扱う", () => {
  for (const code of [
    "VALIDATION_ERROR",
    "UNAUTHENTICATED",
    "FORBIDDEN_ORIGIN",
    "NOT_FOUND",
    "INVITATION_INVALID",
    "INVITATION_LIMIT",
    "USERNAME_TAKEN",
    "EMAIL_TAKEN",
    "FILE_TOO_LARGE",
    "FILE_EMPTY",
    "FILE_NOT_HTML",
    "VERSION_LIMIT",
    "LAST_VERSION",
    "VERSION_DELETED",
    "RATE_LIMITED",
    "INTERNAL_ERROR",
  ]) {
    const response = {
      error: { code, message: "入力エラー", fields: { title: "必須です" } },
    };
    expect(apiErrorSchema.parse(response)).toEqual(response);
  }
  expect(
    apiErrorSchema.safeParse({ error: { code: "UNKNOWN", message: "不明" } })
      .success,
  ).toBe(false);
});
