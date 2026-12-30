import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import environments from "../../apps/web/environments.json" with {
  type: "json",
};
import local from "../../apps/web/local.json" with { type: "json" };

export interface Target {
  remote: boolean;
  env: "local" | keyof typeof environments;
  database: string;
  /** 本体のURL。共有URLが同じ環境のものかを確かめる */
  origin: string;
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

type Environments = Record<
  keyof typeof environments,
  {
    appOrigin: string;
    database: { name: string; id: string | null };
  }
>;

/** 共有URLの検査とD1の操作には必ず同じ環境の設定を使う */
export function parseTarget(
  args: string[],
  config: Environments = environments,
) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      local: { type: "boolean", default: false },
      remote: { type: "boolean", default: false },
      env: { type: "string", multiple: true },
    },
  });
  const { remote } = values;
  if (values.local === remote)
    throw new Error("--local か --remote のどちらか一方を指定してください");
  if (!remote && values.env)
    throw new Error("--env は --remote のときだけ指定できます");
  if (!remote) {
    const target: Target = {
      remote,
      env: "local",
      database: "vernis",
      origin: new URL(local.vars.APP_ORIGIN).origin,
      execute: (sql) => execute(false, "vernis", sql),
    };
    return { target, positionals };
  }
  const env = values.env?.[0];
  if (values.env?.length !== 1 || (env !== "staging" && env !== "live"))
    throw new Error("--remote では --env <staging|live> を1つ指定してください");
  const { database, appOrigin } = config[env];
  if (!database.id?.trim())
    throw new Error(`${env} の database.id が未設定です`);
  const target: Target = {
    remote,
    env,
    database: database.name,
    origin: new URL(appOrigin).origin,
    execute: (sql) => execute(true, database.name, sql),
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
