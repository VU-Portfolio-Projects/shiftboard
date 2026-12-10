import { defineConfig, devices } from "@playwright/test";

/**
 * By default the tests run against a local production server (`next start` on port 3742,
 * which reads `.env.production.local` and so uses the local Docker database). Run `pnpm build`
 * first. Set E2E_BASE_URL to point the same tests at a deployed site, for example the
 * production URL after a deploy.
 */
const external = process.env.E2E_BASE_URL;
const PORT = 3742;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: external ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: external ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } } }],
  webServer: external
    ? undefined
    : {
        command: `pnpm exec next start -p ${PORT}`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: true,
        timeout: 120_000,
        stdout: "ignore",
        stderr: "pipe",
      },
});
