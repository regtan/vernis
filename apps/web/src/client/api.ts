import { apiErrorSchema, type ErrorCode } from "@vernis/shared";
import type { z } from "zod";

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly fields?: Record<string, string>,
    /** 429のとき、次に試せるまでの秒数 */
    readonly retryAfter?: number,
  ) {
    super(code);
  }
}

/** 応答がない、または解釈できない。再試行を案内する */
export class ConnectionFailure extends Error {}

/** 送信は届いたかもしれない。messageで、結果の確かめ方を案内する */
export class UncertainFailure extends Error {}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** FormDataはそのまま、それ以外はJSONとして送る */
  body?: unknown;
  signal?: AbortSignal;
}

/** 認証APIの失敗。独自APIとは応答の形が違う */
export class AuthFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

async function fetchApi(path: `/api/${string}`, options: RequestOptions) {
  const { method = "GET", body, signal } = options;
  const isForm = body instanceof FormData;
  try {
    return await fetch(path, {
      method,
      signal,
      headers:
        body === undefined || isForm
          ? undefined
          : { "Content-Type": "application/json" },
      body: body === undefined || isForm ? body : JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ConnectionFailure();
  }
}

async function send(path: `/api/${string}`, options: RequestOptions) {
  const response = await fetchApi(path, options);
  if (response.ok) return response;
  const parsed = apiErrorSchema.safeParse(
    await readJson(response, options.signal),
  );
  if (!parsed.success) throw new ConnectionFailure();
  const { code, fields } = parsed.data.error;
  const retryAfter = Number(response.headers.get("Retry-After")) || undefined;
  throw new ApiFailure(response.status, code, fields, retryAfter);
}

async function readJson(response: Response, signal?: AbortSignal) {
  try {
    return (await response.json()) as unknown;
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ConnectionFailure();
  }
}

/** 本文のある応答を、共有スキーマで検証して返す */
export async function request<Schema extends z.ZodType>(
  path: `/api/${string}`,
  schema: Schema,
  options: RequestOptions = {},
): Promise<z.infer<Schema>> {
  const response = await send(path, options);
  const parsed = schema.safeParse(await readJson(response, options.signal));
  if (!parsed.success) throw new ConnectionFailure();
  return parsed.data;
}

/** 204など、本文を使わない操作 */
export async function requestVoid(
  path: `/api/${string}`,
  options: RequestOptions,
): Promise<void> {
  await send(path, options);
}

/** 認証APIへの操作。結果は使わず、必要ならセッションを取得し直す */
export async function authPost(path: `/${string}`, body: unknown = {}) {
  const response = await fetchApi(`/api/auth${path}`, { method: "POST", body });
  if (response.ok) return;
  if (response.status === 429) throw new ApiFailure(429, "RATE_LIMITED");
  const { code } = (await readJson(response)) as { code?: unknown };
  if (response.status >= 500 || typeof code !== "string")
    throw new ConnectionFailure();
  throw new AuthFailure(response.status, code);
}
