import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import environments from "../apps/web/environments.json" with { type: "json" };
import web from "../apps/web/local.json" with { type: "json" };

const readContent = () =>
  JSON.parse(readFileSync("apps/content/wrangler.jsonc", "utf8"));

test("TC-15-03 配信には共通のR2と本体RPCだけを設定する", () => {
  const { env, ...content } = readContent();
  expect(Object.keys(env)).toEqual(Object.keys(environments));
  expect(content).toEqual({
    name: "vernis-content",
    main: "src/index.ts",
    compatibility_date: web.compatibility_date,
    vars: { APP_ORIGIN: web.vars.APP_ORIGIN },
    r2_buckets: web.r2_buckets,
    services: [
      {
        binding: "CONTENT_RESOLVER",
        service: web.name,
        entrypoint: "ContentResolver",
      },
    ],
  });
  expect(web.d1_databases[0].binding).toBe("DB");
  expect(web.r2_buckets[0].binding).toBe("WORKS_BUCKET");
});

test("TC-15-03 開発用のOriginと起動設定が一致する", () => {
  const example = readFileSync("apps/web/.dev.vars.example", "utf8").split(
    /\r?\n/,
  );
  for (const [name, value] of Object.entries(web.vars)) {
    expect(example).toContain(`${name}=${value}`);
  }
  expect(web.vars.APP_ORIGIN).not.toBe(web.vars.CONTENT_ORIGIN);
});

test("公開環境は、本体と配信が同じ環境を指し、ほかの環境と資源を共有しない", () => {
  const { env } = readContent();
  for (const [mode, target] of Object.entries(environments)) {
    const content = env[mode];
    expect(content.name).toBe(`vernis-content-${mode}`);
    expect(content.vars).toEqual({ APP_ORIGIN: target.appOrigin });
    expect(content.r2_buckets).toEqual([
      { binding: "WORKS_BUCKET", bucket_name: target.bucket },
    ]);
    expect(content.services[0].service).toBe(target.name);
    // 配信にはD1と認証情報を渡さない
    expect(JSON.stringify(content)).not.toMatch(/d1|SECRET|MAIL/);
    expect(content.observability.logs.invocation_logs).toBe(false);
  }
  const { staging, live } = environments;
  for (const values of [
    [staging.name, live.name, web.name],
    [staging.appOrigin, live.appOrigin, web.vars.APP_ORIGIN],
    [
      staging.database.name,
      live.database.name,
      web.d1_databases[0].database_name,
    ],
    [staging.bucket, live.bucket, web.r2_buckets[0].bucket_name],
    [
      staging.rateLimitPrefix,
      live.rateLimitPrefix,
      web.ratelimits[0].namespace_id[0],
    ],
  ])
    expect(new Set(values).size).toBe(values.length);
});
