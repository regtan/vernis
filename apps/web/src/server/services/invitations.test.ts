import { expect, test } from "vitest";
import { hashCode, newInvitation } from "./invitation-code";
import { invitationStatus } from "./invitations";

test("期限前で、未使用かつ未取消のコードだけが有効になる", () => {
  const base = { usedAt: null, revokedAt: null, expiresAt: 100 };
  expect(invitationStatus(base, 99)).toBe("unused");
  expect(invitationStatus(base, 100)).toBe("expired");
  expect(invitationStatus({ ...base, usedAt: 1 }, 99)).toBe("used");
  expect(invitationStatus({ ...base, revokedAt: 1 }, 99)).toBe("revoked");
  expect(invitationStatus({ ...base, usedAt: 1, revokedAt: 1 }, 200)).toBe(
    "used",
  );
});

test("コードは毎回異なり、区切りと大文字小文字を問わず照合できる", async () => {
  const { code, row } = await newInvitation(0, 30);
  expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/);
  expect((await newInvitation(0, 30)).code).not.toBe(code);
  expect(row.codeHint).toBe(code.slice(-4));
  expect(row.expiresAt).toBe(2_592_000_000);
  expect(JSON.stringify(row)).not.toContain(code);
  expect(await hashCode(` ${code.toLowerCase().replaceAll("-", "")} `)).toBe(
    row.codeHash,
  );
});
