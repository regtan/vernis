import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { createAuth } from "./config";

export const origin = env.APP_ORIGIN;
export const PASSWORD = "correct horse 電池";

/** 招待を通さずに利用者を作る */
export async function createUser(username: string, password = PASSWORD) {
  const context = createExecutionContext();
  const { user } = await createAuth(env, context).api.signUpEmail({
    body: {
      username,
      password,
      name: `${username}の名前`,
      email: `${username.toLowerCase()}@example.com`,
    },
  });
  await waitOnExecutionContext(context);
  return user;
}

let address = 0;
export const nextIp = () => `192.0.2.${++address}`;

/** 回数制限は毎分0秒に戻る。数えている途中で戻らないよう、近ければ過ぎるまで待つ */
export async function avoidLimitReset() {
  const left = 60_000 - (Date.now() % 60_000);
  if (left < 5_000) await new Promise((done) => setTimeout(done, left + 50));
}

export function send(
  path: string,
  body?: unknown,
  { cookie = "", ip = nextIp(), method = body ? "POST" : "GET" } = {},
) {
  return exports.default.fetch(`${origin}${path}`, {
    method,
    redirect: "manual",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      "CF-Connecting-IP": ip,
      ...(cookie && { Cookie: cookie }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

export async function login(username: string, password = PASSWORD) {
  const response = await send("/api/auth/sign-in/username", {
    username,
    password,
  });
  return { response, cookie: cookieOf(response) };
}
