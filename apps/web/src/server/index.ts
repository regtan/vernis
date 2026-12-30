import { createApp } from "./routes/api";
import { smokeRoutes } from "./smoke";

export { ContentResolver } from "./services/content-resolver";

const app = createApp();
app.route("/", smokeRoutes);
export type AppType = typeof app;
export default app;
