/// <reference types="@cloudflare/vitest-pool-workers/types" />
import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env } from "cloudflare:workers";

declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
export function migrateDb() {
  return applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
}
export async function resetDb() {
  const tables = [
    "reaction",
    "comment",
    "work_version",
    "work",
    "invitation",
    "session",
    "account",
    "verification",
    "rate_limit",
    "user",
  ];
  await env.DB.batch(
    tables.map((table) => env.DB.prepare(`DELETE FROM "${table}"`)),
  );
}
