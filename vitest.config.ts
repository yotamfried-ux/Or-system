import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests only. Playwright specs in tests/e2e run with `npm run test:e2e` against a live local stack.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"], exclude: ["tests/e2e/**", "node_modules/**"] },
});
