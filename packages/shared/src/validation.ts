import { z } from "zod";
import { LIMITS, USERNAME_PATTERN } from "./limits";

function hasLength(min: number, max: number) {
  return (value: string) => {
    let length = 0;
    for (const _ of value) {
      if (++length > max) return false;
    }
    return length >= min;
  };
}

// 従来の trim() が除く BOM も Unicode の空白と同様に扱う。
const whitespace = /[\p{White_Space}\uFEFF]/u;
export function trimText(value: string) {
  let start = 0;
  let end = value.length;
  while (start < end && whitespace.test(value.charAt(start))) start++;
  while (end > start && whitespace.test(value.charAt(end - 1))) end--;
  return value.slice(start, end);
}
const trimmedText = z.string().overwrite(trimText);

function requiredText(max: number) {
  return trimmedText
    .refine((value) => !value.includes("\0"), "NUL文字は使用できません")
    .refine(hasLength(1, max), `1〜${max}文字で入力してください`);
}

export const usernameSchema = trimmedText
  .regex(
    USERNAME_PATTERN,
    "IDは半角英数字・ハイフン・下線の3〜30文字で入力してください",
  )
  .toLowerCase();
export const passwordSchema = z
  .string()
  .refine(
    hasLength(LIMITS.passwordMinChars, LIMITS.passwordMaxChars),
    `パスワードは${LIMITS.passwordMinChars}〜${LIMITS.passwordMaxChars}文字で入力してください`,
  );
export const displayNameSchema = requiredText(LIMITS.nameChars);
export const guestNameSchema = displayNameSchema;
export const commentBodySchema = requiredText(LIMITS.commentChars);
export const titleSchema = requiredText(LIMITS.titleChars);
export const optionalTitleSchema = titleSchema.optional();
