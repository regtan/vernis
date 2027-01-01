import { defineConfig } from "@playwright/test";
import environments from "./apps/web/environments.json" with { type: "json" };

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/staging.spec.ts",
  workers: 1,
  retries: 0,
  timeout: 90000,
  expect: { timeout: 15000 },
  reporter: "list",
  preserveOutput: "never",
  outputDir: "test-results/staging",
  use: {
    baseURL: environments.staging.appOrigin,
    trace: "off",
    video: "off",
    screenshot: "off",
  },
  projects: (["chromium", "firefox", "webkit"] as const).map((browserName) => ({
    name: browserName,
    use: { browserName },
  })),
});
