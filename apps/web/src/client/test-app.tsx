import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import type { OwnedWork } from "@vernis/shared";
import { type Session, sessionQuery } from "./auth/session";
import { createQueryClient } from "./queries";
import { createAppRouter } from "./router";

export const alice: NonNullable<Session> = {
  user: { name: "アリス", email: "alice@example.com", emailVerified: true },
};

export const work = (values: Partial<OwnedWork> = {}): OwnedWork => ({
  id: "w1",
  shareUrl: "http://localhost:5173/w/share",
  title: "星空",
  latestVersionNo: 1,
  commentCount: 0,
  reactionCount: 0,
  hidden: false,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...values,
});

/** 画面全体を、指定したログイン状態で描画する */
export function showApp(path: string, session: Session) {
  const client = createQueryClient();
  client.setQueryData(sessionQuery.queryKey, session);
  const router = createAppRouter(
    client,
    createMemoryHistory({ initialEntries: [path] }),
  );
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { client, router };
}

export const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
export const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
