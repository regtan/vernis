// 運営者用コマンドがNode.jsから直接読むため、他のファイルに依存しない
const DAY_MS = 86_400_000;
// 読み間違えやすい I、L、O、U を除いた32文字
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export async function hashCode(code: string) {
  const normalized = code.replace(/[\s-]/g, "").toUpperCase();
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalized),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function newInvitation(now: number, validDays: number) {
  const random = crypto.getRandomValues(new Uint8Array(20));
  const code = Array.from(random, (byte) => ALPHABET[byte % 32])
    .join("")
    .replace(/.{5}(?=.)/g, "$&-");
  return {
    code,
    row: {
      id: crypto.randomUUID(),
      codeHash: await hashCode(code),
      codeHint: code.slice(-4),
      createdAt: now,
      expiresAt: now + validDays * DAY_MS,
    },
  };
}
