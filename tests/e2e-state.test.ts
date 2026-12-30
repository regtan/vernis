import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { expect, test } from "vitest";

test("E2Eは実行ごとに保存先を分け、成功時も失敗時も破棄する", () => {
  const paths = [0, 1].map((status) => {
    const result = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
      import config from "./playwright.config.ts";
      import { mkdirSync } from "node:fs";
      import assert from "node:assert/strict";
      const [web, content] = config.webServer;
      assert.equal(web.env.VERNIS_STATE, content.env.VERNIS_STATE);
      const path = ".wrangler/" + web.env.VERNIS_STATE;
      mkdirSync(path);
      console.log(path);
      process.exitCode = ${status};
    `,
      ],
      { encoding: "utf8" },
    );
    expect(result.status, result.stderr).toBe(status);
    const path = result.stdout.trim();
    expect(path).toMatch(/^\.wrangler\/e2e-[\w-]+\/state$/);
    expect(existsSync(path)).toBe(false);
    return path;
  });
  expect(paths[0]).not.toBe(paths[1]);
});
