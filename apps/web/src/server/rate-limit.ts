import { normalizeIP } from "@better-auth/core/utils/ip";
import type { Context } from "hono";
import { RateLimited } from "./errors";

const PERIOD_SECONDS = 60;

/** IPアドレス単位の概算の制限。超えたら429にする */
export async function limitByIp(c: Context, limiter: RateLimit) {
  const ip = c.req.header("CF-Connecting-IP");
  const key = ip ? normalizeIP(ip, { ipv6Subnet: 64 }) : "unknown";
  const { success } = await limiter.limit({ key });
  if (!success) throw new RateLimited(PERIOD_SECONDS);
}
