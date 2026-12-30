import {
  type AnyRoute,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  type RouterHistory,
} from "@tanstack/react-router";
import { Layout } from "./components/Layout";
import { ErrorNotice, Loading, NotFound } from "./components/Status";

export const rootRoute = createRootRoute({ component: Layout });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: lazyRouteComponent(() => import("./routes/index"), "Home"),
});

const routeTree = rootRoute.addChildren([indexRoute]);

export function routerOptions<Tree extends AnyRoute>(
  tree: Tree,
  history?: RouterHistory,
) {
  return {
    routeTree: tree,
    history,
    defaultNotFoundComponent: () => <NotFound />,
    defaultPendingComponent: Loading,
    // 画面の読み込みに失敗すると結果が残るため、ページごと読み直す
    defaultErrorComponent: ({ error }: { error: unknown }) => (
      <ErrorNotice error={error} onRetry={() => window.location.reload()} />
    ),
  };
}

export function createAppRouter(history?: RouterHistory) {
  return createRouter(routerOptions(routeTree, history));
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
