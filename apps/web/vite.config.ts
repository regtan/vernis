import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import local from "./local.json" with { type: "json" };

export default defineConfig(({ command, mode }) => ({
  server: {
    port: Number(new URL(local.vars.APP_ORIGIN).port),
    strictPort: true,
  },
  plugins: [
    tailwindcss(),
    cloudflare({
      remoteBindings: false,
      persistState: {
        path: process.env.VERNIS_STATE ?? "../../.wrangler/state",
      },
      config(config) {
        if (command === "serve") {
          config.worker.env = {
            ...config.worker.env,
            MAIL_LOG: { type: "r2", name: "local-mail-log" },
            ...(mode === "smoke" && { SMOKE: { type: "text", value: "1" } }),
          };
        }
        return config;
      },
    }),
  ],
}));
