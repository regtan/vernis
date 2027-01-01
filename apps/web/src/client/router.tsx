import type { QueryClient } from "@tanstack/react-query";
import {
  type AnyRoute,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  type RouterHistory,
} from "@tanstack/react-router";
import { forgetSession, requireGuest, requireSession } from "./auth/session";
import { parseLinkSearch } from "./auth/verification";
import { Layout } from "./components/Layout";
import { ErrorNotice, Loading, NotFound } from "./components/Status";
import { VerificationNotice } from "./components/VerificationNotice";
import { createQueryClient } from "./queries";

export const rootRoute = createRootRouteWithContext<{
  queryClient: QueryClient;
}>()({ component: Layout });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: lazyRouteComponent(() => import("./routes/index"), "Home"),
});

const forgotPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/forgot-password",
  component: lazyRouteComponent(
    () => import("./routes/forgot-password"),
    "ForgotPassword",
  ),
});
const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reset-password",
  component: lazyRouteComponent(
    () => import("./routes/reset-password"),
    "ResetPassword",
  ),
});
const sharedWorkRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/w/$shareId",
  component: lazyRouteComponent(
    () => import("./routes/shared-work"),
    "SharedWork",
  ),
});

const guestRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "guest",
  validateSearch: ({ next }: Record<string, unknown>): { next?: string } =>
    typeof next === "string" ? { next } : {},
  beforeLoad: ({ context, search }) =>
    requireGuest(context.queryClient, search.next),
});
const loginRoute = createRoute({
  getParentRoute: () => guestRoute,
  path: "/login",
  component: lazyRouteComponent(() => import("./routes/login"), "Login"),
});
const signupRoute = createRoute({
  getParentRoute: () => guestRoute,
  path: "/signup",
  component: lazyRouteComponent(() => import("./routes/signup"), "Signup"),
});

const protectedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "protected",
  beforeLoad: ({ context, location }) =>
    requireSession(context.queryClient, location.href),
  component: () => (
    <>
      <VerificationNotice />
      <Outlet />
    </>
  ),
});
const invitationsRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/invitations",
  component: lazyRouteComponent(
    () => import("./routes/invitations"),
    "Invitations",
  ),
});
const settingsRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/settings",
  validateSearch: parseLinkSearch,
  component: lazyRouteComponent(() => import("./routes/settings"), "Settings"),
});
const worksRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/works",
  component: lazyRouteComponent(() => import("./routes/works"), "Works"),
});
const newWorkRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/works/new",
  component: lazyRouteComponent(() => import("./routes/works-new"), "NewWork"),
});
const workDetailRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/works/$id",
  component: lazyRouteComponent(
    () => import("./routes/work-detail"),
    "WorkDetail",
  ),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/terms",
    component: lazyRouteComponent(() => import("./routes/legal"), "Terms"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/privacy",
    component: lazyRouteComponent(() => import("./routes/legal"), "Privacy"),
  }),

  forgotPasswordRoute,
  resetPasswordRoute,
  sharedWorkRoute,
  guestRoute.addChildren([loginRoute, signupRoute]),
  protectedRoute.addChildren([
    worksRoute,
    newWorkRoute,
    workDetailRoute,
    invitationsRoute,
    settingsRoute,
  ]),
]);

export function routerOptions<Tree extends AnyRoute>(
  tree: Tree,
  queryClient: QueryClient,
  history?: RouterHistory,
) {
  return {
    caseSensitive: true,
    routeTree: tree,
    history,
    context: { queryClient },
    defaultNotFoundComponent: () => <NotFound />,
    defaultPendingComponent: Loading,
    // 画面の読み込みに失敗すると結果が残るため、ページごと読み直す
    defaultErrorComponent: ({ error }: { error: unknown }) => (
      <ErrorNotice error={error} onRetry={() => window.location.reload()} />
    ),
  };
}

export function createAppRouter(
  queryClient: QueryClient,
  history?: RouterHistory,
) {
  return createRouter(routerOptions(routeTree, queryClient, history));
}

export function createApp(history?: RouterHistory) {
  const client = createQueryClient(async () => {
    await forgetSession(client);
    await router.invalidate();
  });
  const router = createAppRouter(client, history);
  return { client, router };
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
