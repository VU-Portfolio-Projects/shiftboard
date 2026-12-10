import { defineConfig, devices } from "@playwright/test";

/**
 * By default the tests start the app through `netlify dev` (which attaches the local
 * Netlify Database) and run against it. Set E2E_BASE_URL to point the same tests at a
 * deployed site, for example the production URL after a deploy.
 */
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: external ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: external ?? "http://localhost:8891",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } } }],
  webServer: external
    ? undefined
    : { command: "netlify dev", url: "http://localhost:8891", reuseExistingServer: true, timeout: 180_000, stdout: "ignore", stderr: "pipe" },
});
