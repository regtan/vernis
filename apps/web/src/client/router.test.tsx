// @vitest-environment jsdom
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { sessionQuery } from "./auth/session";
import { ErrorNotice, Loading } from "./components/Status";
import { apiQuery, createQueryClient } from "./queries";
import { createAppRouter, rootRoute, routerOptions } from "./router";
import { Home } from "./routes/index";

const schema = z.object({ title: z.string() });
function Slow() {
  const query = useQuery(apiQuery("/api/v1/slow", schema));
  if (query.isPending) return <Loading />;
  if (query.isError)
    return (
      <ErrorNotice error={query.error} onRetry={() => void query.refetch()} />
    );
  return <h1>{query.data.title}</h1>;
}
const home = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: Home,
});
const slow = createRoute({
  getParentRoute: () => rootRoute,
  path: "/slow",
  component: Slow,
});

function guestClient() {
  const client = createQueryClient();
  client.setQueryData(sessionQuery.queryKey, null);
  return client;
}

function show(path: string) {
  const client = guestClient();
  const router = createRouter(
    routerOptions(
      rootRoute.addChildren([home, slow]),
      client,
      createMemoryHistory({ initialEntries: [path] }),
    ),
  );
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  return router;
}
beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("画面を離れると取得を中断し、遅れた応答で表示を変えない", async () => {
  let finish = (_: Response) => {};
  let signal: AbortSignal | undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn((_: string, init: RequestInit) => {
      signal = init.signal ?? undefined;
      return new Promise<Response>((resolve) => {
        finish = resolve;
      });
    }),
  );
  const router = show("/slow");
  expect((await screen.findByRole("status")).textContent).toBe("読み込み中");
  await act(() => router.navigate({ to: "/" }));
  await screen.findByRole("heading", { level: 1, name: /URLひとつ/ });
  expect(signal?.aborted).toBe(true);
  expect(document.activeElement?.id).toBe("main");
  await act(async () => finish(Response.json({ title: "古い応答" })));
  expect(screen.queryByText("古い応答")).toBeNull();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
    "URLひとつ",
  );
});

test("失敗を日本語で案内し、再試行で回復する", async () => {
  const fetch = vi.fn(async () =>
    Response.json(
      { error: { code: "INTERNAL_ERROR", message: "raw" } },
      { status: 500 },
    ),
  );
  vi.stubGlobal("fetch", fetch);
  show("/slow");
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("処理できませんでした");
  expect(alert.textContent).not.toContain("raw");
  expect(fetch).toHaveBeenCalledOnce();
  fetch.mockResolvedValue(Response.json({ title: "回復した" }));
  fireEvent.click(screen.getByRole("button", { name: "再試行" }));
  await screen.findByRole("heading", { name: "回復した" });
  expect(screen.queryByRole("alert")).toBeNull();
});

test("未知のパスだけを404にする", async () => {
  const client = guestClient();
  const router = createAppRouter(
    client,
    createMemoryHistory({ initialEntries: ["/missing"] }),
  );
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "ページが見つかりません" });
  expect(document.title).toBe("ページが見つかりません | Vernis");
  fireEvent.click(screen.getByRole("link", { name: "トップへ戻る" }));
  await screen.findByRole("heading", { level: 1, name: /URLひとつ/ });
  await waitFor(() => expect(document.title).toBe("Vernis"));
});
