import { defineConfig, devices } from "@playwright/test";

// E2E against the LOCAL review stack (next dev/start on REVIEW_BASE_URL + local Supabase).
// Each spec creates its own synthetic users; specs never depend on the review seed.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 2,
  reporter: [["list"], ["json", { outputFile: "docs/frontend/evidence/raw/e2e-results.json" }]],
  use: { baseURL: process.env.REVIEW_BASE_URL ?? "http://127.0.0.1:3100", trace: "off", locale: "he-IL", timezoneId: "Asia/Jerusalem",
    // Review-only design variant (OR_V=b|c) so every journey is re-run under each candidate.
    ...(process.env.OR_V ? { storageState: { cookies: [{ name: "or_v", value: process.env.OR_V, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" as const }], origins: [] } } : {}) },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"], browserName: "chromium" } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
});
