import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, expect, test } from "vitest";
import { createUser } from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";
import {
  CLAIM_MS,
  claimInvitation,
  confirmClaim,
  issueInvitation,
  isUsableCode,
  releaseClaim,
} from "./invitations";

const DB = env.DB;
const NOW = 1_800_000_000_000;
const DAYS_30 = 30 * 86_400_000;
let issuer: string;
beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  issuer = (await createUser("issuer")).id;
});

const count = (where: string) =>
  DB.prepare(`SELECT count(*) AS n FROM invitation WHERE ${where}`).first("n");
async function issue(n: number) {
  const issued = [];
  for (let i = 0; i < n; i++)
    issued.push(await issueInvitation(DB, issuer, NOW));
  return issued;
}

test("D1にコード本体を残さない", async () => {
  const [{ code }] = await issue(1);
  const { results } = await DB.prepare("SELECT * FROM invitation").all();
  const stored = JSON.stringify(results);
  expect(stored).not.toContain(code);
  expect(stored).not.toContain(code.replaceAll("-", ""));
});

test("TC-05-B02 30日の直前まで使え、経過すると使えない", async () => {
  const [first, second] = await issue(2);
  const last = NOW + DAYS_30 - 1;
  expect(await isUsableCode(DB, first.code, last)).toBe(true);
  expect(await claimInvitation(DB, first.code, last)).toEqual({
    id: first.id,
    usedAt: last,
  });
  expect(await isUsableCode(DB, second.code, NOW + DAYS_30)).toBe(false);
  expect(await claimInvitation(DB, second.code, NOW + DAYS_30)).toBeNull();
});

test("同時に発行しても5件を超えず、確定した使用は戻せない", async () => {
  await issue(4);
  const results = await Promise.allSettled([
    issueInvitation(DB, issuer, NOW),
    issueInvitation(DB, issuer, NOW),
  ]);
  const issued = results.filter((result) => result.status === "fulfilled");
  expect(issued).toHaveLength(1);
  expect(results.find((r) => r.status === "rejected")?.reason.code).toBe(
    "INVITATION_LIMIT",
  );
  expect(await count("used_at IS NULL")).toBe(5);

  const claims = await Promise.all([
    claimInvitation(DB, issued[0].value.code, NOW),
    claimInvitation(DB, issued[0].value.code, NOW),
  ]);
  const claim = claims.find((value) => value !== null);
  expect(claims.filter(Boolean)).toHaveLength(1);
  if (!claim) return;
  const user = await createUser("invited");
  expect(await confirmClaim(DB, claim, user.id)).toBe(true);
  expect(await confirmClaim(DB, claim, issuer)).toBe(false);
  expect(await releaseClaim(DB, claim, NOW)).toBe(false);
  expect(await count(`used_by = '${user.id}'`)).toBe(1);
});

test("登録の処理中のコードも枠に数え、10分を過ぎたら戻さない", async () => {
  for (const [elapsed, canIssue] of [
    [CLAIM_MS, false],
    [CLAIM_MS + 1, true],
  ] as const) {
    await DB.prepare("DELETE FROM invitation").run();
    const [{ code }] = await issue(5);
    const claim = await claimInvitation(DB, code, NOW);
    expect(claim).not.toBeNull();
    if (!claim) return;
    const later = NOW + elapsed;
    const added = await issueInvitation(DB, issuer, later).catch(() => null);
    expect(added !== null).toBe(canIssue);
    expect(await releaseClaim(DB, claim, later)).toBe(!canIssue);
    expect(await count("used_at IS NULL")).toBe(5);
  }
});

test("別の使用や、他人の枠に影響しない", async () => {
  const [{ code }] = await issue(5);
  const claim = await claimInvitation(DB, code, NOW);
  expect(claim).not.toBeNull();
  if (!claim) return;
  const stale = { ...claim, usedAt: NOW - 1 };
  expect(await releaseClaim(DB, stale, NOW)).toBe(false);
  expect(await confirmClaim(DB, stale, issuer)).toBe(false);
  const other = await createUser("other");
  await expect(issueInvitation(DB, other.id, NOW)).resolves.toBeDefined();
});
