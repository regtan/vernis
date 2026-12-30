import type {
  Comment,
  ReactionKey,
  ReactionSummary,
  SharedWork,
} from "@vernis/shared";
import { REACTIONS } from "@vernis/shared";
import { vi } from "vitest";

export const comment = (
  id: string,
  values: Partial<Comment> = {},
): Comment => ({
  id,
  authorName: "ゲストA",
  body: `本文${id}`,
  versionNo: 1,
  versionDeleted: false,
  createdAt: "2026-12-01T00:00:00.000Z",
  canDelete: false,
  ...values,
});
export const failure = (
  status: number,
  code: string,
  headers?: Record<string, string>,
) => Response.json({ error: { code, message: "x" } }, { status, headers });

const PATH = "/api/v1/shared/s1";
type Reply = Response | Promise<Response>;

/** 作品を1件持つサーバー。変更への応答は、テストごとに差し替えられる */
export function serveWork(comments: Comment[] = []) {
  const server = {
    work: {
      title: "星空",
      ownerName: "アリス",
      isOwner: false,
      latestVersionNo: 2,
      versions: [1, 2].map((versionNo) => ({
        versionNo,
        contentUrl: `http://localhost:8787/v/${versionNo}`,
        createdAt: "2026-12-01T00:00:00.000Z",
      })),
    } as SharedWork | null,
    comments,
    reactions: (Object.keys(REACTIONS) as ReactionKey[]).map(
      (key): ReactionSummary => ({ key, count: 2, reacted: false }),
    ),
    /** 変更の前に割り込む。応答を返せば、変更せずにそれを使う */
    intercept: undefined as
      | ((method: string, path: string) => Reply | undefined)
      | undefined,
    calls: [] as string[],
    bodies: [] as Record<string, unknown>[],
    count: (call: string) =>
      server.calls.filter((made) => made.startsWith(call)).length,
  };
  const page = (url: URL) => {
    const from = Number(url.searchParams.get("cursor") ?? 0);
    const items = server.comments.slice(from, from + 50);
    const next = from + 50;
    return Response.json({
      items,
      nextCursor: next < server.comments.length ? `${next}` : null,
    });
  };
  const change = (method: string, path: string, body: string) => {
    if (path === "/comments") {
      const input = JSON.parse(body);
      server.bodies.push(input);
      const added = comment(`new${server.comments.length}`, {
        authorName: input.guestName ?? "アリス",
        body: input.body,
        versionNo: input.versionNo,
        canDelete: true,
      });
      server.comments = [...server.comments, added];
      return Response.json(added, { status: 201 });
    }
    const [, kind, id] = path.split("/");
    if (kind === "comments") {
      server.comments = server.comments.filter((item) => item.id !== id);
      return new Response(null, { status: 204 });
    }
    const reacted = method === "PUT";
    server.reactions = server.reactions.map((item) =>
      item.key === id && item.reacted !== reacted
        ? { ...item, reacted, count: item.count + (reacted ? 1 : -1) }
        : item,
    );
    return Response.json(server.reactions);
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init: RequestInit) => {
      const url = new URL(input, "http://localhost");
      const path = url.pathname.replace(PATH, "");
      const method = init.method ?? "GET";
      server.calls.push(`${method} ${path}`);
      const replaced = await server.intercept?.(method, path);
      if (replaced) return replaced;
      if (!server.work) return failure(404, "NOT_FOUND");
      if (method !== "GET") return change(method, path, String(init.body));
      if (path === "/comments") return page(url);
      if (path === "/reactions") return Response.json(server.reactions);
      return Response.json(server.work);
    }),
  );
  return server;
}
