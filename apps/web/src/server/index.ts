import { WorkerEntrypoint } from "cloudflare:workers";

import type { Env } from "./env";
import { createApp } from "./routes/api";
import { smokeRoutes } from "./smoke";

export class ContentResolver extends WorkerEntrypoint<Env> {
  async resolve(contentKey: string): Promise<{ objectKey: string } | null> {
    if (this.env.SMOKE !== "1") return null;
    return this.env.DB.prepare("SELECT objectKey FROM smoke WHERE id = ?")
      .bind(contentKey)
      .first<{ objectKey: string }>();
  }
}

const app = createApp();
app.route("/", smokeRoutes);
export type AppType = typeof app;
export default app;
