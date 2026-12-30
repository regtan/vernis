import { newInvitation } from "../../apps/web/src/server/services/invitation-code.ts";
import { LIMITS } from "../../packages/shared/src/limits.ts";
import type { Io, Target } from "./target.ts";

export async function createInvite(target: Target, io: Io) {
  if (
    target.remote &&
    !(await io.confirm(
      `${target.env} の ${target.database} に招待コードを登録します。よろしいですか?`,
    ))
  ) {
    io.print("中止しました。何も書き込んでいません。");
    return false;
  }
  const { code, row } = await newInvitation(Date.now(), LIMITS.invitationDays);
  // 値はすべてここで生成した英数字と整数で、外部の入力を含まない
  const rows = target.execute(
    `INSERT INTO invitation (id, code_hash, code_hint, created_at, expires_at)
     VALUES ('${row.id}', '${row.codeHash}', '${row.codeHint}', ${row.createdAt}, ${row.expiresAt})
     RETURNING id`,
  );
  if (rows[0]?.id !== row.id) throw new Error("登録を確認できませんでした");
  io.print(
    `招待コード: ${code}\n有効期限: ${LIMITS.invitationDays}日間\nこのコードは再表示できません。`,
  );
  return true;
}
