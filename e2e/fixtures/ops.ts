import { spawnSync } from "node:child_process";
import { parseTarget } from "../../scripts/ops/target";
import { setHidden } from "../../scripts/ops/work";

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

/** 運営者が確認に同意したものとして、公開状態を切り替える */
export async function setVisibility(shareUrl: string, hidden: boolean) {
  process.env.VERNIS_OPS_STATE = process.env.VERNIS_E2E_STATE;
  const { target } = parseTarget(["--local"]);
  const io = { confirm: async () => true, print: () => {} };
  await setHidden(target, io, shareUrl, hidden);
}
