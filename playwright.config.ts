import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { basename } from "node:path";
import { defineConfig } from "@playwright/test";
import local from "./apps/web/local.json" with { type: "json" };

function createRunDirectory() {
  mkdirSync(".wrangler", { recursive: true });
  const dir = mkdtempSync(".wrangler/e2e-");
  process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
  return basename(dir);
}

const run = createRunDirectory();
// 設定はテストの実行役でも読み直されるため、最初に決めた保存先を引き継ぐ
process.env.VERNIS_E2E_STATE ??= `.wrangler/${run}/state`;
const env = {
  VERNIS_REGISTRY: `${run}/registry`,
  VERNIS_STATE: `${run}/state`,
  WRANGLER_CI_DISABLE_CONFIG_WATCHING: "true",
  CHOKIDAR_USEPOLLING: "true",
};
export default defineConfig({
  testDir: "e2e",
  ...(process.env.VERNIS_WEBKIT_ISOLATION === "1"
    ? {
        projects: [
          {
            name: "webkit-isolation",
            testMatch: "**/isolation.spec.ts",
            use: { browserName: "webkit" as const },
          },
        ],
      }
    : { testMatch: "**/*.spec.ts" }),
  testIgnore: ["**/staging.spec.ts", "**/performance/**"],
  // たまにしか起きない失敗を、後から調べられるようにする
  use: { trace: "retain-on-failure" },
  webServer: [
    {
      command: "pnpm db:migrate && pnpm dev --mode smoke",
      port: Number(new URL(local.vars.APP_ORIGIN).port),
      reuseExistingServer: false,
      env,
    },
    {
      command: "pnpm dev:content",
      port: Number(new URL(local.vars.CONTENT_ORIGIN).port),
      reuseExistingServer: false,
      env,
    },
  ],
});
