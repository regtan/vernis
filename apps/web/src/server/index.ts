import type { Env } from "./env";
import { createApp } from "./routes/api";
import { runDailyJob } from "./scheduled/cleanup";
import { smokeRoutes } from "./smoke";

export { ContentResolver } from "./services/content-resolver";

const app = createApp();
app.route("/", smokeRoutes);
export type AppType = typeof app;
export default {
  fetch: app.fetch,
  scheduled: (_, env) => runDailyJob(env),
} satisfies ExportedHandler<Env>;
