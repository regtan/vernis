import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import web from "../apps/web/local.json" with { type: "json" };

test("TC-15-03 配信には共通のR2と本体RPCだけを設定する", () => {
  const content = JSON.parse(
    readFileSync("apps/content/wrangler.jsonc", "utf8"),
  );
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
