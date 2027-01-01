import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e/performance",
  testMatch: "display.spec.ts",
  workers: 1,
  retries: 0,
  timeout: 100000,
  reporter: "list",
  preserveOutput: "never",
  outputDir: "test-results/performance",
  use: {
    browserName: "chromium",
    trace: "off",
    video: "off",
    screenshot: "off",
    serviceWorkers: "block",
  },
});
