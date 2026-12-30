import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { currentUser } from "../auth/require-auth";
import type { Env } from "../env";
import { randomKey } from "./upload";

export type Actor =
  | { kind: "user"; userId: string; name: string }
  | { kind: "guest"; guestHash: string };
type AppContext = Context<{ Bindings: Env }>;

const COOKIE = "vernis_guest";
/** ブラウザが受け付ける最長の期間 */
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

async function hash(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * コメントやリアクションをした本人を判定する。閲覧だけでは識別子を発行しない。
 * ログイン中は利用者だけとし、同じブラウザのゲストとしての権限は加えない
 */
export async function readActor(c: AppContext): Promise<Actor | null> {
  const user = await currentUser(c);
  if (user) return { kind: "user", userId: user.id, name: user.name };
  const guestId = getCookie(c, COOKIE, "host");
  // 自分が発行した形のものだけを使う
  if (!guestId || !/^[\w-]{27}$/.test(guestId)) return null;
  return { kind: "guest", guestHash: await hash(guestId) };
}

/** 識別子がなければ発行する。入力の検証が済んでから呼ぶ */
export async function issueGuest(c: AppContext): Promise<Actor> {
  const guestId = randomKey();
  setCookie(c, COOKIE, guestId, {
    prefix: "host",
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "Lax",
    maxAge: MAX_AGE_SECONDS,
  });
  return { kind: "guest", guestHash: await hash(guestId) };
}

/** リアクションの主体。利用者とゲストの値が重ならないようにする */
export const actorKey = (actor: Actor) =>
  actor.kind === "user" ? `u:${actor.userId}` : `g:${actor.guestHash}`;
