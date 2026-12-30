export interface Env {
  APP_ORIGIN: string;
  CONTENT_ORIGIN: string;
  ASSETS: Fetcher;
  DB: D1Database;
  WORKS_BUCKET: R2Bucket;
  SIGNUP_LIMITER: RateLimit;
  /** コメントとリアクションの合計 */
  FEEDBACK_LIMITER: RateLimit;
  EMAIL?: SendEmail;
  BETTER_AUTH_SECRET: string;
  MAIL_FROM: string;
  /** 検証環境で送ってよい宛先。カンマ区切り。本番では設定しない */
  MAIL_ALLOWLIST?: string;
  /** メールの記録先。ローカルとテストだけに置き、あれば外部へ送らない */
  MAIL_LOG?: R2Bucket;
  SMOKE?: string;
}
