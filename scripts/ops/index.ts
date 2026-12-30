import { createInvite } from "./invite-create.ts";
import { parseTarget, terminal } from "./target.ts";

const usage = `使い方:
  pnpm ops invite:create --local
  pnpm ops invite:create --remote --database <名前>`;

const [command, ...args] = process.argv.slice(2);
try {
  if (command !== "invite:create") throw new Error(usage);
  const { target, positionals } = parseTarget(args);
  if (positionals.length > 0) throw new Error(usage);
  if (!(await createInvite(target, terminal))) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
