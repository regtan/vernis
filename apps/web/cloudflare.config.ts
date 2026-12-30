import * as entrypoint from "./src/server/index.ts" with { type: "cf-worker" };

export default () => ({
  worker: { name: "vernis-web", compatibilityDate: "2026-12-17", entrypoint },
});
