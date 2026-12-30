import { spawnSync } from "node:child_process";

/** 起動中のテスト用D1に対して、運営者用のコマンドを実行する */
export function ops(...args: string[]) {
  const state = process.env.VERNIS_E2E_STATE;
  if (!state) throw new Error("テスト用の保存先が設定されていません");
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ["scripts/ops/index.ts", ...args],
    {
      encoding: "utf8",
      env: { ...process.env, VERNIS_OPS_STATE: state },
    },
  );
  if (status !== 0)
    throw new Error(`運営者用のコマンドに失敗しました: ${args[0]}\n${stderr}`);
  return stdout;
}
