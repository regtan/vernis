import type { Io, Target } from "./target.ts";

const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
/** タイトルに含まれる制御文字で、端末の表示を変えられないようにする */
const printable = (value: string) => value.replaceAll(/\p{Cc}|\p{Cf}/gu, "�");

function shareIdOf(target: Target, shareUrl: string) {
  const url = URL.parse(shareUrl);
  const shareId = url?.pathname.match(/^\/w\/([\w-]{27})$/)?.[1];
  if (!url || !shareId)
    throw new Error("共有URL（https://…/w/…）を指定してください");
  if (url.origin !== target.origin)
    throw new Error(
      `共有URLが接続先の環境と一致しません。接続先は ${target.origin} です`,
    );
  return shareId;
}

/** 作品を非公開にする。または解除する。データは消さない */
export async function setHidden(
  target: Target,
  io: Io,
  shareUrl: string,
  hidden: boolean,
) {
  const shareId = shareIdOf(target, shareUrl);
  const [work] = target.execute(
    `SELECT id, title, hidden_at FROM work WHERE share_id = ${quote(shareId)}`,
  );
  if (!work) throw new Error("Dropが見つかりません");
  const id = String(work.id);
  const title = String(work.title);
  const hiddenAt = work.hidden_at === null ? null : Number(work.hidden_at);
  const label = `「${printable(title)}」`;
  if ((hiddenAt !== null) === hidden) {
    io.print(
      `${label}はすでに${hidden ? "非公開" : "公開中"}です。何も変更していません。`,
    );
    return true;
  }
  const place = target.remote
    ? `${target.env} の ${target.database}`
    : "ローカル";
  const action = hidden ? "非公開にします" : "公開に戻します";
  if (!(await io.confirm(`${place}: ${label}を${action}。よろしいですか?`))) {
    io.print("中止しました。何も変更していません。");
    return false;
  }
  // 確認した内容から変わっていないときだけ変更する
  const updated = target.execute(
    `UPDATE work SET hidden_at = ${hidden ? Date.now() : "NULL"}
     WHERE id = ${quote(id)} AND title = ${quote(title)}
       AND hidden_at IS ${hiddenAt === null ? "NULL" : hiddenAt}
     RETURNING id`,
  );
  if (updated[0]?.id !== id)
    throw new Error(
      "確認している間にDropが変更されたため、何も変更していません。もう一度実行してください",
    );
  io.print(`${label}を${hidden ? "非公開にしました" : "公開に戻しました"}。`);
  return true;
}
