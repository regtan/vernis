import { createInvite } from "./invite-create.ts";
import { parseTarget, terminal } from "./target.ts";
import { setHidden } from "./work.ts";

const usage = `使い方:
  pnpm ops invite:create <接続先>
  pnpm ops work:hide <共有URL> <接続先>
  pnpm ops work:unhide <共有URL> <接続先>

接続先:
  --local
  --remote --database <名前> --origin <本体のURL>`;

const [command, ...args] = process.argv.slice(2);
async function run() {
  const { target, positionals } = parseTarget(args);
  if (command === "invite:create" && positionals.length === 0)
    return createInvite(target, terminal);
  if (
    (command === "work:hide" || command === "work:unhide") &&
    positionals.length === 1
  )
    return setHidden(target, terminal, positionals[0], command === "work:hide");
  throw new Error(usage);
}
try {
  if (!(await run())) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
