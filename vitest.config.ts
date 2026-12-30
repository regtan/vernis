import {
  cloudflareTest,
  readD1Migrations,
} from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";
import { unstable_readConfig } from "wrangler";
import { bundleContent } from "./apps/web/bundle-content.ts";
import local from "./apps/web/local.json" with { type: "json" };

const workers = [
  "apps/**/src/**/*.workers.test.ts",
  "apps/web/src/server/db/migrations.test.ts",
  "apps/web/src/server/pagination.test.ts",
  "apps/web/src/server/**/*.integration.test.ts",
];
const content = unstable_readConfig({ config: "apps/content/wrangler.jsonc" });
const [bucket] = content.r2_buckets;
const [resolver] = content.services ?? [];
if (
  !content.name ||
  !content.main ||
  !bucket.bucket_name ||
  !resolver ||
  resolver.service !== local.name ||
  content.vars.APP_ORIGIN !== local.vars.APP_ORIGIN
)
  throw new Error("配信Workerの接続設定が不正です");
const project = "workers";
// pool-workers 0.23 は本体の名前をプロジェクト名から生成し直す。
const webName = `vitest-pool-workers-runner-${project}`;
const compatibilityDate = "2026-08-22";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: [
            "{apps,packages}/**/src/**/*.test.{ts,tsx}",
            "tests/**/*.test.ts",
            "e2e/**/*.test.ts",
          ],
          exclude: [...workers, "**/node_modules/**"],
        },
      },
      {
        plugins: [
          cloudflareTest({
            main: `apps/web/${local.main}`,
            wrangler: { configPath: "apps/web/local.json" },
            remoteBindings: false,
            miniflare: {
              // pool-workers 0.23 同梱の workerd が扱える最新日。
              compatibilityDate,
              serviceBindings: { CONTENT: content.name },
              r2Buckets: { MAIL_LOG: "local-mail-log" },
              workers: [
                {
                  name: content.name,
                  compatibilityDate,
                  modules: true,
                  script: await bundleContent(content.main),
                  bindings: content.vars,
                  r2Buckets: { [bucket.binding]: bucket.bucket_name },
                  serviceBindings: {
                    [resolver.binding]: {
                      name: webName,
                      entrypoint: resolver.entrypoint,
                    },
                  },
                },
              ],
              bindings: {
                SMOKE: "1",
                BETTER_AUTH_SECRET: "test-only-value-that-is-not-a-secret",
                TEST_MIGRATIONS: await readD1Migrations("apps/web/migrations"),
              },
            },
          }),
        ],
        test: {
          name: project,
          include: workers,
          // 本体の読み込みは数秒かかる。最初のテストの制限時間に含めない
          setupFiles: ["apps/web/src/server/test-setup.ts"],
        },
      },
    ],
    coverage: {
      provider: "istanbul",
      include: ["apps/*/src/**/*.{ts,tsx}", "packages/*/src/**/*.ts"],
      exclude: ["**/*.test.*", "**/*.d.ts"],
      reporter: ["text", "html"],
      thresholds: { lines: 80 },
    },
  },
});
