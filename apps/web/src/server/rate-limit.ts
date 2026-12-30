import type { Context } from "hono";
import { RateLimited } from "./errors";

const PERIOD_SECONDS = 60;

/** IPアドレス単位の概算の制限。超えたら429にする */
export async function limitByIp(c: Context, limiter: RateLimit) {
  const key = c.req.header("CF-Connecting-IP") ?? "unknown";
  const { success } = await limiter.limit({ key });
  if (!success) throw new RateLimited(PERIOD_SECONDS);
}
