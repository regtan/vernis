import { expect, test } from "vitest";
import { toInvitation } from "../services/invitations";

test("4つの状態に変換し、ハッシュや利用者を応答に含めない", () => {
  const row = {
    id: "1",
    codeHash: "private-hash",
    codeHint: "WXYZ",
    issuedBy: "private-user",
    usedBy: "private-user",
    createdAt: 0,
    expiresAt: 100,
    usedAt: null,
    revokedAt: null,
  };
  const base = {
    id: "1",
    codeHint: "WXYZ",
    createdAt: "1970-01-01T00:00:00.000Z",
    expiresAt: "1970-01-01T00:00:00.100Z",
  };
  expect(toInvitation(row, 50)).toEqual({ ...base, status: "unused" });
  expect(toInvitation({ ...row, usedAt: 1 }, 50)).toEqual({
    ...base,
    status: "used",
  });
  expect(toInvitation({ ...row, revokedAt: 1 }, 50)).toEqual({
    ...base,
    status: "revoked",
  });
  expect(toInvitation(row, 100)).toEqual({ ...base, status: "expired" });
});
