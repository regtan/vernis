import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { beforeAll, beforeEach, expect, test } from "vitest";
import { invitation } from "./db/schema";
import { migrateDb, resetDb } from "./db/test-db";
import { pagination } from "./pagination";

beforeAll(migrateDb);
beforeEach(resetDb);
test.each([
  ["asc", undefined, 50],
  ["desc", "100", 100],
] as const)("同時刻101件を%sで重複なく取得", async (direction, limit, size) => {
  const db = drizzle(env.DB);
  const ids = Array.from({ length: 101 }, (_, i) => String(i).padStart(3, "0"));
  await env.DB.batch(
    ids.map((id) =>
      env.DB.prepare(
        "INSERT INTO invitation(id,code_hash,code_hint,created_at,expires_at) VALUES (?,?,'hint',1,2)",
      ).bind(id, id),
    ),
  );
  if (direction === "desc") ids.reverse();
  let cursor: string | undefined;
  const seen: string[] = [];
  do {
    const p = pagination({ limit, cursor }, invitation, direction);
    expect(p.take).toBe(size + 1);
    const rows = await db
      .select()
      .from(invitation)
      .where(p.where)
      .orderBy(...p.orderBy)
      .limit(p.take);
    const page = p.page(rows);
    expect(page.items.length).toBe(Math.min(size, 101 - seen.length));
    seen.push(...page.items.map((row) => row.id));
    if (seen.length === 101) expect(page.nextCursor).toBeNull();
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  expect(seen).toEqual(ids);
});
test.each([
  { cursor: "!" },
  { cursor: btoa("{}") },
  { limit: "101" },
  { limit: "0" },
  { limit: "1.5" },
])("不正な一覧条件 %j", (query) => {
  expect(() => pagination(query, invitation, "asc")).toThrowError(
    /cursor|limit/,
  );
});
