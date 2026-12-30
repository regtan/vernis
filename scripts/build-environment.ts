import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { unstable_readConfig } from "wrangler";
import environments from "../apps/web/environments.json" with { type: "json" };
import local from "../apps/web/local.json" with { type: "json" };

const mode = process.argv[2];
assert(mode === "staging" || mode === "live");
const target = environments[mode];
const other = environments[mode === "live" ? "staging" : "live"];
const output = "apps/web/.cloudflare/output/v1";
const manifest = `${output}/config.json`;

// Viteが設定の読み込みで止まると、プラグインが前回の出力を掃除する前に終了する。
function invalidate() {
  if (existsSync(manifest)) renameSync(manifest, `${manifest}.invalid`);
}

function checkWeb() {
  const { buildContext } = JSON.parse(readFileSync(manifest, "utf8"));
  assert.deepEqual(buildContext, { mode, isPreview: false });
  const worker = JSON.parse(
    readFileSync(`${output}/workers/default/worker.config.json`, "utf8"),
  );
  assert.partialDeepStrictEqual(worker, {
    name: target.name,
    workersDev: false,
    previewUrls: false,
    observability: { logs: { invocationLogs: false } },
  });
  assert.deepEqual(worker.domains, [new URL(target.appOrigin).hostname]);
  const limiters = Object.fromEntries(
    local.ratelimits.map(({ name, namespace_id, simple }) => [
      name,
      {
        type: "rate-limit",
        namespace: target.rateLimitPrefix + namespace_id.slice(1),
        simple,
      },
    ]),
  );
  assert.deepEqual(worker.env, {
    ASSETS: { type: "assets" },
    APP_ORIGIN: { type: "text", value: target.appOrigin },
    CONTENT_ORIGIN: { type: "text", value: target.contentOrigin },
    MAIL_FROM: { type: "text", value: target.mailFrom },
    BETTER_AUTH_SECRET: { type: "secret" },
    ...(mode === "staging" && { MAIL_ALLOWLIST: { type: "secret" } }),
    ...limiters,
    EMAIL: { type: "send-email" },
    DB: { type: "d1", ...target.database },
    WORKS_BUCKET: { type: "r2", name: target.bucket },
  });
  for (const values of [
    [target.name, other.name, local.name],
    [target.appOrigin, other.appOrigin, local.vars.APP_ORIGIN],
    [target.contentOrigin, other.contentOrigin, local.vars.CONTENT_ORIGIN],
    [
      target.database.name,
      other.database.name,
      local.d1_databases[0].database_name,
    ],
    [target.database.id, other.database.id, local.d1_databases[0].database_id],
    [target.bucket, other.bucket, local.r2_buckets[0].bucket_name],
    [
      target.rateLimitPrefix,
      other.rateLimitPrefix,
      local.ratelimits[0].namespace_id[0],
    ],
  ])
    assert.equal(new Set(values).size, 3, "環境間で設定が重複しています");
}

function checkContent() {
  const config = "apps/content/wrangler.jsonc";
  const content = unstable_readConfig({ config, env: mode });
  assert.equal(content.name, `vernis-content-${mode}`);
  const origin = new URL(String(target.contentOrigin));
  assert.equal(origin.origin, target.contentOrigin);
  assert.equal(origin.protocol, "https:");
  assert.equal(origin.hostname.split(".")[0], content.name);
  assert(origin.hostname.endsWith(".workers.dev"));
  assert.equal(content.workers_dev, true);
  assert.equal(content.preview_urls, false);
  assert.equal(content.observability?.logs?.invocation_logs, false);
  assert.deepEqual(content.vars, { APP_ORIGIN: target.appOrigin });
  assert.deepEqual(content.r2_buckets, [
    { binding: "WORKS_BUCKET", bucket_name: target.bucket },
  ]);
  assert.deepEqual(content.services, [
    {
      binding: "CONTENT_RESOLVER",
      service: target.name,
      entrypoint: "ContentResolver",
    },
  ]);
  const report = execFileSync(
    "wrangler",
    ["deploy", "--dry-run", "--config", config, "--env", mode],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        WRANGLER_SEND_METRICS: "false",
        WRANGLER_LOG_PATH: ".wrangler/logs",
      },
    },
  );
  for (const binding of [
    `WORKS_BUCKET (${target.bucket})`,
    `CONTENT_RESOLVER (${target.name}#ContentResolver)`,
    `APP_ORIGIN ("${target.appOrigin}")`,
  ])
    assert(report.includes(`env.${binding}`), binding);
}

invalidate();
try {
  execFileSync("pnpm", ["--dir", "apps/web", "build", "--mode", mode], {
    stdio: "inherit",
  });
  checkWeb();
  checkContent();
} catch (error) {
  invalidate();
  throw error;
}
