import { WORK_SANDBOX } from "@vernis/shared";

export interface Env {
  APP_ORIGIN: string;
  WORKS_BUCKET: Pick<R2Bucket, "get">;
  CONTENT_RESOLVER: {
    resolve(contentKey: string): Promise<{ objectKey: string } | null>;
  };
}

function respond(
  env: Env,
  status: number,
  body: BodyInit,
  headers: Record<string, string> = {
    "Content-Type": "text/plain; charset=utf-8",
  },
) {
  return new Response(body, {
    status,
    headers: {
      ...headers,
      "Content-Security-Policy": `sandbox ${WORK_SANDBOX}; frame-ancestors ${env.APP_ORIGIN}`,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "private, no-store",
    },
  });
}

async function readWork(env: Env, contentKey: string) {
  const allowed = await env.CONTENT_RESOLVER.resolve(contentKey);
  if (!allowed) return null;
  const object = await env.WORKS_BUCKET.get(allowed.objectKey);
  const html = await object?.arrayBuffer();
  // 読んでいる間に、削除されたり非公開になったりしていないかを確かめる
  return (await env.CONTENT_RESOLVER.resolve(contentKey)) && html;
}

export default {
  async fetch(request, env) {
    const contentKey = new URL(request.url).pathname.match(
      /^\/v\/([\w-]{1,64})$/,
    )?.[1];
    if (!contentKey) return respond(env, 404, "見つかりませんでした。");
    if (request.method !== "GET")
      return respond(env, 405, "この方法では取得できません。", {
        Allow: "GET",
        "Content-Type": "text/plain; charset=utf-8",
      });
    try {
      const html = await readWork(env, contentKey);
      return html
        ? respond(env, 200, html, {
            "Content-Type": "text/html; charset=utf-8",
          })
        : respond(env, 404, "このDropは表示できません。");
    } catch {
      // 例外の内容には保存先のキーが含まれ得るため、記録しない
      console.error({ delivery: "failed" });
      return respond(
        env,
        503,
        "Dropを読み込めませんでした。時間をおいて再度お試しください。",
      );
    }
  },
} satisfies ExportedHandler<Env>;
