import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { hashCode } from "../../apps/web/src/server/services/invitation-code.ts";
import { createInvite } from "../../scripts/ops/invite-create.ts";
import {
  parseTarget,
  type Target,
  wranglerArgs,
} from "../../scripts/ops/target.ts";

mkdirSync(".wrangler", { recursive: true });
const state = mkdtempSync(".wrangler/ops-test-");
process.env.VERNIS_OPS_STATE = state;
const env = { ...process.env, VERNIS_STATE: state };
const run = (command: string, ...args: string[]) =>
  spawnSync(command, args, { encoding: "utf8", env });

beforeAll(() => {
  const { status, stderr } = run("pnpm", "db:migrate");
  expect(status, stderr).toBe(0);
}, 60_000);
afterAll(() => rmSync(state, { recursive: true, force: true }));

test("TC-05-02 投稿者がいなくても、運営者がローカルに発行できる", async () => {
  const { status, stdout, stderr } = run(
    process.execPath,
    "scripts/ops/index.ts",
    "invite:create",
    "--local",
  );
  expect(status, stderr).toBe(0);
  const code = stdout.match(/招待コード: (\S+)/)?.[1] ?? "";
  const query = run(
    "pnpm",
    "exec",
    "wrangler",
    ...wranglerArgs(false, "vernis", "SELECT * FROM invitation"),
  );
  const rows = JSON.parse(query.stdout)[0].results;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    code_hash: await hashCode(code),
    code_hint: code.slice(-4),
    issued_by: null,
    used_at: null,
    revoked_at: null,
  });
  expect(rows[0].expires_at - rows[0].created_at).toBe(30 * 86_400_000);
}, 60_000);

test("接続先を1つに決められない指定は受け付けない", () => {
  for (const args of [
    [],
    ["--local", "--remote"],
    ["--remote"],
    ["--remote", "--database", "x"],
    ["--remote", "--database", "x", "--origin", "example.com"],
    ["--local", "--origin", "https://example.com"],
    ["--local", "--database", "x"],
    ["--unknown"],
  ])
    expect(() => parseTarget(args)).toThrow();
  const { target } = parseTarget([
    "--remote",
    "--database",
    "sample",
    "--origin",
    "https://example.com/",
  ]);
  expect(target).toMatchObject({
    remote: true,
    database: "sample",
    origin: "https://example.com",
  });
  expect(wranglerArgs(true, "sample", "SELECT 1")).not.toContain("--local");
  expect(wranglerArgs(false, "vernis", "SELECT 1")).not.toContain("--remote");
});

test("リモートの確認を断ると書き込まず、コードも表示しない", async () => {
  const execute = vi.fn((sql: string) => [
    { id: sql.match(/VALUES \('([^']+)'/)?.[1] },
  ]);
  const target: Target = {
    remote: true,
    database: "sample",
    origin: "https://example.com",
    execute,
  };
  const print = vi.fn();
  expect(
    await createInvite(target, { confirm: async () => false, print }),
  ).toBe(false);
  expect(execute).not.toHaveBeenCalled();
  expect(JSON.stringify(print.mock.calls)).not.toContain("招待コード");

  const confirm = vi.fn(async () => true);
  expect(await createInvite(target, { confirm, print })).toBe(true);
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining("sample"));
  expect(execute).toHaveBeenCalledOnce();
});

test("登録に失敗したらコードを表示しない", async () => {
  const print = vi.fn();
  const target: Target = {
    remote: false,
    database: "vernis",
    origin: "http://localhost:5173",
    execute: () => [],
  };
  await expect(
    createInvite(target, { confirm: async () => true, print }),
  ).rejects.toThrow();
  expect(print).not.toHaveBeenCalled();
});
