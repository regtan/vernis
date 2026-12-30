import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

export interface Target {
  remote: boolean;
  database: string;
  /** SQLを実行し、最初の結果の行を返す。失敗したら例外を出す */
  execute(sql: string): Record<string, unknown>[];
}
export interface Io {
  confirm(message: string): Promise<boolean>;
  print(message: string): void;
}

const LOCAL_CONFIG = "apps/web/local.json";
export const LOCAL_STATE = ".wrangler/state";

export function wranglerArgs(remote: boolean, database: string, sql: string) {
  const place = remote
    ? ["--remote", "--yes"]
    : [
        "--local",
        "--config",
        LOCAL_CONFIG,
        "--persist-to",
        process.env.VERNIS_OPS_STATE ?? LOCAL_STATE,
      ];
  return ["d1", "execute", database, ...place, "--json", "--command", sql];
}

function execute(remote: boolean, database: string, sql: string) {
  const { status, stdout, stderr } = spawnSync(
    "pnpm",
    ["exec", "wrangler", ...wranglerArgs(remote, database, sql)],
    {
      encoding: "utf8",
      env: { ...process.env, WRANGLER_LOG_PATH: ".wrangler/logs" },
    },
  );
  if (status !== 0)
    throw new Error(`D1の操作に失敗しました\n${stderr || stdout}`);
  return JSON.parse(stdout)[0].results;
}

/** 接続先は必ず明示させる。リモートではデータベース名も指定させる */
export function parseTarget(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      local: { type: "boolean", default: false },
      remote: { type: "boolean", default: false },
      database: { type: "string" },
    },
  });
  const { local, remote, database } = values;
  if (local === remote)
    throw new Error("--local か --remote のどちらか一方を指定してください");
  if (remote && !database)
    throw new Error("--remote では --database <名前> も指定してください");
  if (local && database)
    throw new Error("--database は --remote のときだけ指定できます");
  const name = database ?? "vernis";
  const target: Target = {
    remote,
    database: name,
    execute: (sql) => execute(remote, name, sql),
  };
  return { target, positionals };
}

export const terminal: Io = {
  async confirm(message) {
    if (!process.stdin.isTTY) return false;
    const prompt = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const answer = await prompt.question(`${message} [y/N] `);
    prompt.close();
    return /^y(es)?$/i.test(answer.trim());
  },
  print: (message) => console.log(message),
};
