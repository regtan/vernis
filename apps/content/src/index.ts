import "@vernis/shared";

interface Env {
  WORKS_BUCKET: R2Bucket;
  CONTENT_RESOLVER: {
    resolve(contentKey: string): Promise<{ objectKey: string } | null>;
  };
  SMOKE?: string;
}

export default {
  async fetch(request, env) {
    const id = new URL(request.url).pathname.match(
      /^\/__smoke\/([a-f0-9-]{36})$/,
    )?.[1];
    if (env.SMOKE === "1" && id) {
      const result = await env.CONTENT_RESOLVER.resolve(id);
      const object = result && (await env.WORKS_BUCKET.get(result.objectKey));
      if (object) return new Response(await object.text());
    }
    return new Response(null, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
