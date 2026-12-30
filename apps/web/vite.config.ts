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
        if (command === "serve" && mode === "smoke") {
          config.worker.env = {
            ...config.worker.env,
            SMOKE: { type: "text", value: "1" },
          };
        }
        return config;
      },
    }),
  ],
}));
