import { WorkerEntrypoint } from "cloudflare:workers";
import type { Env } from "../env";

/** 作品配信Workerだけが呼ぶ。配信してよい版のときだけ、保存先のキーを返す */
export class ContentResolver extends WorkerEntrypoint<Env> {
  resolve(contentKey: string): Promise<{ objectKey: string } | null> {
    return this.env.DB.prepare(
      `SELECT v.content_key AS objectKey
       FROM work_version v JOIN work w ON w.id = v.work_id
       WHERE v.content_key = ? AND v.deleted_at IS NULL AND w.hidden_at IS NULL`,
    )
      .bind(contentKey)
      .first<{ objectKey: string }>();
  }
}
