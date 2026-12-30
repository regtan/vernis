import {
  type Invitation,
  type InvitationPage,
  type InvitationStatus,
  LIMITS,
} from "@vernis/shared";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { invitation } from "../db/schema";
import { Conflict } from "../errors";
import { type PageQuery, pagination } from "../pagination";
import { hashCode, newInvitation } from "./invitation-code";

/** 使用済みにしてから利用者を記録するまでを、登録の処理中とみなす時間 */
export const CLAIM_MS = 600_000;

interface InvitationState {
  usedAt: number | null;
  revokedAt: number | null;
  expiresAt: number;
}
export function invitationStatus(
  { usedAt, revokedAt, expiresAt }: InvitationState,
  now: number,
): InvitationStatus {
  if (usedAt !== null) return "used";
  if (revokedAt !== null) return "revoked";
  return expiresAt > now ? "unused" : "expired";
}

type InvitationRow = InvitationState &
  Pick<typeof invitation.$inferSelect, "id" | "codeHint" | "createdAt">;
/** 応答に使う項目だけを選ぶ */
export function toInvitation(row: InvitationRow, now: number): Invitation {
  return {
    id: row.id,
    codeHint: row.codeHint,
    status: invitationStatus(row, now),
    createdAt: new Date(row.createdAt).toISOString(),
    expiresAt: new Date(row.expiresAt).toISOString(),
  };
}

export async function listInvitations(
  db: Db,
  issuedBy: string,
  query: PageQuery,
): Promise<InvitationPage> {
  const { where, orderBy, take, page } = pagination(query, invitation, "desc");
  const rows = await db
    .select({
      id: invitation.id,
      codeHint: invitation.codeHint,
      createdAt: invitation.createdAt,
      expiresAt: invitation.expiresAt,
      usedAt: invitation.usedAt,
      revokedAt: invitation.revokedAt,
    })
    .from(invitation)
    .where(and(eq(invitation.issuedBy, issuedBy), where))
    .orderBy(...orderBy)
    .limit(take);
  const { items, nextCursor } = page(rows);
  const now = Date.now();
  const active = await db.$client
    .prepare(COUNT_ACTIVE)
    .bind(...countParams(issuedBy, now))
    .first<number>("active");
  if (active === null)
    throw new Error("招待コードの件数を取得できませんでした");
  const available = Math.max(0, LIMITS.activeInvitationsPerUser - active);
  return {
    available,
    items: items.map((row) => toInvitation(row, now)),
    nextCursor,
  };
}

// invitationStatus() の unused と同じ条件。?は現在時刻
const USABLE = "used_at IS NULL AND revoked_at IS NULL AND expires_at > ?";

const COUNT_ACTIVE = `SELECT count(*) AS active FROM invitation
         WHERE issued_by = ? AND (
           (${USABLE})
           OR (used_by IS NULL AND used_at >= ?)
         )`;
const countParams = (issuedBy: string, now: number) =>
  [issuedBy, now, now - CLAIM_MS] as const;

/** 登録の処理中のコードも枠に数え、未使用へ戻っても上限を超えないようにする */
export async function issueInvitation(
  db: D1Database,
  issuedBy: string,
  now = Date.now(),
) {
  const { code, row } = await newInvitation(now, LIMITS.invitationDays);
  const { meta } = await db
    .prepare(
      `INSERT INTO invitation (id, code_hash, code_hint, issued_by, created_at, expires_at)
       SELECT ?, ?, ?, ?, ?, ?
       WHERE (
         ${COUNT_ACTIVE}
       ) < ?`,
    )
    .bind(
      row.id,
      row.codeHash,
      row.codeHint,
      issuedBy,
      row.createdAt,
      row.expiresAt,
      ...countParams(issuedBy, now),
      LIMITS.activeInvitationsPerUser,
    )
    .run();
  if (meta.changes !== 1) throw new Conflict("INVITATION_LIMIT");
  return { code, ...row };
}

export async function isUsableCode(
  db: D1Database,
  code: string,
  now = Date.now(),
) {
  const row = await db
    .prepare(`SELECT 1 FROM invitation WHERE code_hash = ? AND ${USABLE}`)
    .bind(await hashCode(code), now)
    .first();
  return row !== null;
}

export interface Claim {
  id: string;
  usedAt: number;
}
/** コードを使用済みにする。同時に呼ばれても、成功するのは1件だけ */
export async function claimInvitation(
  db: D1Database,
  code: string,
  now = Date.now(),
): Promise<Claim | null> {
  return db
    .prepare(
      `UPDATE invitation SET used_at = ?
       WHERE code_hash = ? AND ${USABLE}
       RETURNING id, used_at AS usedAt`,
    )
    .bind(now, await hashCode(code), now)
    .first<Claim>();
}

/** 使用した利用者を記録する */
export async function confirmClaim(
  db: D1Database,
  claim: Claim,
  userId: string,
) {
  const { meta } = await db
    .prepare(
      "UPDATE invitation SET used_by = ? WHERE id = ? AND used_at = ? AND used_by IS NULL",
    )
    .bind(userId, claim.id, claim.usedAt)
    .run();
  return meta.changes === 1;
}

/** 未使用に戻す。時間が過ぎたら枠が空いているため、使用済みのまま残す */
export async function releaseClaim(
  db: D1Database,
  claim: Claim,
  now = Date.now(),
) {
  const { meta } = await db
    .prepare(
      "UPDATE invitation SET used_at = NULL WHERE id = ? AND used_at = ? AND used_at >= ? AND used_by IS NULL",
    )
    .bind(claim.id, claim.usedAt, now - CLAIM_MS)
    .run();
  return meta.changes === 1;
}

/** 本人の未使用のコードだけを取り消す */
export async function revokeInvitation(
  db: D1Database,
  id: string,
  issuedBy: string,
  now = Date.now(),
) {
  const { meta } = await db
    .prepare(
      `UPDATE invitation SET revoked_at = ? WHERE id = ? AND issued_by = ? AND ${USABLE}`,
    )
    .bind(now, id, issuedBy, now)
    .run();
  return meta.changes === 1;
}
