import local from "./local.json" with { type: "json" };
import * as entrypoint from "./src/server/index.ts" with { type: "cf-worker" };

const [db] = local.d1_databases;
const [bucket] = local.r2_buckets;
const limiters = Object.fromEntries(
  local.ratelimits.map(({ name, namespace_id, simple }) => [
    name,
    {
      type: "rate-limit" as const,
      namespace: namespace_id,
      simple: { limit: simple.limit, period: simple.period as 60 },
    },
  ]),
);

export default () => ({
  worker: {
    name: local.name,
    compatibilityDate: local.compatibility_date,
    compatibilityFlags: local.compatibility_flags,
    entrypoint,
    assets: {
      runWorkerFirst: true,
      notFoundHandling: "single-page-application",
    },
    exports: { ContentResolver: { type: "worker" } },
    env: {
      ASSETS: { type: "assets" },
      APP_ORIGIN: { type: "text", value: local.vars.APP_ORIGIN },
      CONTENT_ORIGIN: { type: "text", value: local.vars.CONTENT_ORIGIN },
      MAIL_FROM: { type: "text", value: local.vars.MAIL_FROM },
      BETTER_AUTH_SECRET: { type: "secret" },
      ...limiters,
      EMAIL: { type: "send-email" },
      [db.binding]: { type: "d1", name: db.database_name, id: db.database_id },
      [bucket.binding]: { type: "r2", name: bucket.bucket_name },
    },
  },
});
