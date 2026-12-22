import { describe, expect, it, afterEach, vi } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

describe("public release guards", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("review tools are off in production unless REVIEW_DEPLOYMENT=on", async () => {
    const { reviewTools } = await import("../src/lib/review");
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("REVIEW_DEPLOYMENT", "");
    expect(reviewTools()).toBe(false);
    vi.stubEnv("NODE_ENV", "test");
    expect(reviewTools()).toBe(false);
    vi.stubEnv("REVIEW_DEPLOYMENT", "on");
    expect(reviewTools()).toBe(true);
  });

  it("nothing internal is served from public/", () => {
    for (const bad of ["public/review-shots", "public/temp-imagery"]) expect(existsSync(bad)).toBe(false);
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
    for (const f of walk("public")) expect(f).not.toMatch(/readme|manifest\.json|review|temp/i);
  });

  it("public source has no internal image labels or development wording", () => {
    const files = ["src/app/(public)/page.tsx", "src/app/(public)/landing-view.tsx", "src/app/(public)/legal-doc.tsx", "src/app/(public)/lead-form.tsx", "src/styles/ds.css"];
    for (const f of files) expect(readFileSync(f, "utf8")).not.toMatch(/תמונה זמנית|גרסת דף|tmp-label|גרסת בדיקה/);
  });
});
