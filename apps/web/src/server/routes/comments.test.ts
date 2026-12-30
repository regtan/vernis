import { expect, test } from "vitest";
import type { Actor } from "../services/actor";
import { canDelete } from "../services/comments";

const user = (userId: string): Actor => ({ kind: "user", userId, name: "x" });
const guest = (guestHash: string): Actor => ({ kind: "guest", guestHash });

test("コメントは、作品の投稿者と本人だけが削除できる", () => {
  const byGuest = { userId: null, guestHash: "本人" };
  expect(canDelete(byGuest, "投稿者", user("投稿者"))).toBe(true);
  expect(canDelete(byGuest, "投稿者", guest("本人"))).toBe(true);
  expect(canDelete(byGuest, "投稿者", guest("第三者"))).toBe(false);
  expect(canDelete(byGuest, "投稿者", user("第三者"))).toBe(false);
  expect(canDelete(byGuest, "投稿者", null)).toBe(false);
  const byUser = { userId: "本人", guestHash: null };
  expect(canDelete(byUser, "投稿者", user("本人"))).toBe(true);
  expect(canDelete(byUser, "投稿者", guest("本人"))).toBe(false);
  // 退会した人のコメントは、識別できない閲覧者のものにならない
  const orphan = { userId: null, guestHash: null };
  expect(canDelete(orphan, "投稿者", null)).toBe(false);
  expect(canDelete(orphan, "投稿者", guest("第三者"))).toBe(false);
});
