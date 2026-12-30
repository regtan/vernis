/// <reference types="@cloudflare/vitest-pool-workers/types" />
import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env } from "cloudflare:workers";
import type { Env as AppEnv } from "../env";

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import("../index");
    }
    interface Env extends AppEnv {
      MAIL_LOG: R2Bucket;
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
