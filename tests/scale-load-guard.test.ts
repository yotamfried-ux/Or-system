import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { assertSafeLoadTarget, evaluateStageResult, LOAD_TARGETS, ProdGuardError } from "./load/load-guard.mjs";
import { buildSyntheticManifest, SCALE_TIERS } from "./load/synthetic-generator.mjs";

describe("load suite prod guard", () => {
  it("refuses production hosts containing or-system- (case-insensitive)", () => {
    for (const url of [
      "https://or-system-dtghxha5oq-uc.a.run.app",
      "https://OR-SYSTEM-prod.example.com",
      "http://sub.or-system-service.local:3000",
    ]) {
      expect(() => assertSafeLoadTarget(url)).toThrow(ProdGuardError);
      try {
        assertSafeLoadTarget(url);
      } catch (err) {
        expect((err as ProdGuardError).exitCode).toBe(2);
      }
    }
  });

  it("refuses missing, malformed, or non-http URLs", () => {
    expect(() => assertSafeLoadTarget("")).toThrow(ProdGuardError);
    expect(() => assertSafeLoadTarget("not-a-url")).toThrow(ProdGuardError);
    expect(() => assertSafeLoadTarget("ftp://127.0.0.1:8103")).toThrow(ProdGuardError);
  });

  it("allows loopback and staging URLs", () => {
    expect(assertSafeLoadTarget("http://127.0.0.1:8103/path")).toBe("http://127.0.0.1:8103");
    expect(assertSafeLoadTarget("https://or-review-staging-dtghxha5oq-uc.a.run.app")).toBe(
      "https://or-review-staging-dtghxha5oq-uc.a.run.app",
    );
  });

  it("exits 2 when production-suite.mjs is invoked with a prod LOAD_BASE_URL", () => {
    const res = spawnSync(process.execPath, ["tests/load/production-suite.mjs"], {
      env: { ...process.env, LOAD_BASE_URL: "https://or-system-dtghxha5oq-uc.a.run.app" },
      encoding: "utf8",
      timeout: 15_000,
    });
    expect(res.status).toBe(2);
    expect(res.stderr).toMatch(/or-system-/i);
  });

  it("enforces SLO thresholds (p95<800ms, p99<1500ms, err<1%, cap 180s)", () => {
    expect(LOAD_TARGETS).toEqual({
      p95Ms: 800,
      p99Ms: 1500,
      errorRatePct: 1,
      scenarioTimeoutMs: 180_000,
    });
    expect(evaluateStageResult({ p95Ms: 120, p99Ms: 300, errorRate: 0, timedOut: false }).passed).toBe(true);
    expect(evaluateStageResult({ p95Ms: 800, p99Ms: 900, errorRate: 0, timedOut: false }).passed).toBe(false);
    expect(evaluateStageResult({ p95Ms: 200, p99Ms: 1500, errorRate: 0, timedOut: false }).passed).toBe(false);
    expect(evaluateStageResult({ p95Ms: 200, p99Ms: 300, errorRate: 1, timedOut: false }).passed).toBe(false);
    expect(evaluateStageResult({ p95Ms: 200, p99Ms: 300, errorRate: 0, timedOut: true }).passed).toBe(false);
  });
});

describe("synthetic generator scale baseline", () => {
  it("provides >=5000 users, >=200 coaches, and >=200k hot-table rows in S2_EXPLAIN", () => {
    expect(SCALE_TIERS.S2_EXPLAIN.coaches).toBeGreaterThanOrEqual(200);
    expect(SCALE_TIERS.S2_EXPLAIN.trainees).toBeGreaterThanOrEqual(5_000);
    const manifest = buildSyntheticManifest({ tier: "S2_EXPLAIN" });
    expect(manifest.expectedCounts.coaches).toBeGreaterThanOrEqual(200);
    expect(manifest.expectedCounts.users).toBeGreaterThanOrEqual(5_000);
    expect(manifest.expectedCounts.totalMeaningfulRecords).toBeGreaterThanOrEqual(200_000);
  });
});
