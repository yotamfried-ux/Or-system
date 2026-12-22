import { defineConfig, devices } from "@playwright/test";

// E2E against the LOCAL review stack (next dev/start on REVIEW_BASE_URL + disposable PostgreSQL).
// Each spec creates its own synthetic users; specs never depend on the review seed.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: process.env.PLAYWRIGHT_WORKERS ? Number(process.env.PLAYWRIGHT_WORKERS) : (process.env.CI ? 2 : 1),
  reporter: [["list"], ["json", { outputFile: "docs/frontend/evidence/raw/e2e-results.json" }]],
  use: { baseURL: process.env.REVIEW_BASE_URL ?? "http://127.0.0.1:3100", trace: "off", locale: "he-IL", timezoneId: "Asia/Jerusalem",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"], browserName: "chromium" } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    // iPhone Safari engine (WebKit) for the public landing only: 3D flips, entrance motion and layout on iOS.
    { name: "iphone-safari", use: { ...devices["iPhone 15"] }, testMatch: /landing-(dec12|motion|early)\.spec\.ts$/ },
  ],
});
