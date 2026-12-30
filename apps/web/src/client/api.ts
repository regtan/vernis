import { apiErrorSchema, type ErrorCode } from "@vernis/shared";
import type { z } from "zod";

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly fields?: Record<string, string>,
  ) {
    super(code);
  }
}

/** 応答がない、または解釈できない。再試行を案内する */
export class ConnectionFailure extends Error {}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** FormDataはそのまま、それ以外はJSONとして送る */
  body?: unknown;
  signal?: AbortSignal;
}

async function send(path: `/api/${string}`, options: RequestOptions) {
  const { method = "GET", body, signal } = options;
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(path, {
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
  if (response.ok) return response;
  const parsed = apiErrorSchema.safeParse(await readJson(response, signal));
  if (!parsed.success) throw new ConnectionFailure();
  const { code, fields } = parsed.data.error;
  throw new ApiFailure(response.status, code, fields);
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
