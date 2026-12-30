import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";
import environments from "../apps/web/environments.json" with { type: "json" };

test("公開ビルドは両環境の生成物を検査し、設定不足なら前の生成物も使えなくする", () => {
  const cwd = mkdtempSync(join(tmpdir(), "vernis-build-"));
  try {
    for (const path of [
      "package.json",
      "tsconfig.json",
      "scripts",
      "apps/web",
      "apps/content",
    ]) {
      cpSync(path, join(cwd, path), {
        recursive: true,
        filter: (source) =>
          !/\/(node_modules|dist|\.cloudflare|\.wrangler|\.env.*|\.dev\.vars.*)$/.test(
            source,
          ),
      });
    }
    for (const dir of [".", "apps/web", "apps/content"]) {
      symlinkSync(
        resolve(dir, "node_modules"),
        join(cwd, dir, "node_modules"),
        "dir",
      );
    }
    const config = join(cwd, "apps/web/environments.json");
    const output = join(cwd, "apps/web/.cloudflare/output/v1/config.json");
    const targets = structuredClone(environments);
    const modes = ["staging", "live"] as const;
    for (const mode of modes) {
      Object.assign(targets[mode], {
        contentOrigin: `https://vernis-content-${mode}.example.workers.dev`,
      });
      Object.assign(targets[mode].database, { id: crypto.randomUUID() });
    }
    for (const mode of modes) {
      const build = () => {
        const result = spawnSync("pnpm", [`build:${mode}`], {
          cwd,
          encoding: "utf8",
        });
        return { status: result.status, log: result.stdout + result.stderr };
      };
      writeFileSync(config, JSON.stringify(targets));
      const success = build();
      expect(success.status, success.log).toBe(0);
      expect(existsSync(output)).toBe(true);
      const worker = JSON.parse(
        readFileSync(
          join(output, "../workers/default/worker.config.json"),
          "utf8",
        ),
      );
      expect(worker.name).toBe(targets[mode].name);
      expect(worker.env.DB.id).toBe(targets[mode].database.id);
      expect(worker.env.CONTENT_ORIGIN.value).toBe(targets[mode].contentOrigin);
      const missing = structuredClone(targets);
      Object.assign(missing[mode], { contentOrigin: null });
      Object.assign(missing[mode].database, { id: null });
      writeFileSync(config, JSON.stringify(missing));
      const failure = build();
      expect(failure.status).toBe(1);
      expect(failure.log).toContain(`${mode} の contentOrigin と database.id`);
      expect(existsSync(output)).toBe(false);
    }
    // 設定の読み込みに成功しても、生成物に手元の値が入ったら配備させない。
    writeFileSync(config, JSON.stringify(targets));
    const source = join(cwd, "apps/web/cloudflare.config.ts");
    writeFileSync(
      source,
      readFileSync(source, "utf8").replace(
        "target?.bucket ?? bucket.bucket_name",
        "bucket.bucket_name",
      ),
    );
    const mixed = spawnSync("pnpm", ["build:live"], { cwd, encoding: "utf8" });
    expect(mixed.status).toBe(1);
    expect(mixed.stderr).toContain("vernis-works-live");
    expect(existsSync(output)).toBe(false);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 120000);
