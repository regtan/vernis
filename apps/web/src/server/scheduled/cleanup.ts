import { LONGEST_RATE_LIMIT_SECONDS } from "../auth/config";
import type { Env } from "../env";
import { logDailyJob } from "../logger";

type Bindings = Pick<Env, "DB" | "WORKS_BUCKET">;
const GRACE_MS = 24 * 60 * 60 * 1000;
const LIST_ATTEMPTS = 3;

export interface FileReport {
  deleted: number;
  /** 照合か削除に失敗し、次回に回したファイルの数 */
  skipped: number;
  /** 最後のページまで確かめたか */
  complete: boolean;
}

/** 24時間以上前に保存され、有効な版から使われていないHTMLを消す */
export async function cleanUpFiles(
  { DB, WORKS_BUCKET }: Bindings,
  now: number,
  // D1の照合とR2の削除を、1回でまとめて行える件数
  pageSize = 500,
): Promise<FileReport> {
  const report: FileReport = { deleted: 0, skipped: 0, complete: false };
  const listPage = async (cursor: string | undefined) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await WORKS_BUCKET.list({ cursor, limit: pageSize });
      } catch {
        if (attempt === LIST_ATTEMPTS) return null;
      }
    }
  };
  let cursor: string | undefined;
  for (;;) {
    const page = await listPage(cursor);
    if (!page) return report;
    // 保存したばかりのファイルは、これからD1に登録されることがある
    const old = page.objects
      .filter(({ uploaded }) => uploaded.getTime() <= now - GRACE_MS)
      .map(({ key }) => key);
    if (old.length > 0)
      try {
        const { results } = await DB.prepare(
          `SELECT content_key FROM work_version
           WHERE deleted_at IS NULL
             AND content_key IN (SELECT value FROM json_each(?))`,
        )
          .bind(JSON.stringify(old))
          .all<{ content_key: string }>();
        const used = new Set(results.map((row) => row.content_key));
        const unused = old.filter((key) => !used.has(key));
        if (unused.length > 0) await WORKS_BUCKET.delete(unused);
        report.deleted += unused.length;
      } catch {
        // 使われているか分からないまま消さない
        report.skipped += old.length;
      }
    if (!page.truncated) break;
    cursor = page.cursor;
  }
  report.complete = true;
  return report;
}

/** 期限切れの認証データを消す。失敗した表はnullにし、残りを続ける */
export async function cleanUpAuth({ DB }: Pick<Env, "DB">, now: number) {
  const remove = async (sql: string, limit: number) => {
    try {
      return (await DB.prepare(sql).bind(limit).run()).meta.changes;
    } catch {
      return null;
    }
  };
  // 条件をDELETEに含め、直前に更新された行を残す
  return {
    session: await remove("DELETE FROM session WHERE expires_at <= ?", now),
    verification: await remove(
      "DELETE FROM verification WHERE expires_at <= ?",
      now,
    ),
    rateLimit: await remove(
      "DELETE FROM rate_limit WHERE last_request < ?",
      now - LONGEST_RATE_LIMIT_SECONDS * 1000,
    ),
  };
}

export async function runDailyJob(env: Bindings, now = Date.now()) {
  const files = await cleanUpFiles(env, now);
  const auth = await cleanUpAuth(env, now);
  logDailyJob(files, auth);
}
