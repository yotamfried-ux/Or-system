// Production-target safety guard and SLO thresholds for load suites.
export const LOAD_TARGETS = {
  p95Ms: 800,
  p99Ms: 1500,
  errorRatePct: 1,
  scenarioTimeoutMs: 180_000,
};

export class ProdGuardError extends Error {
  constructor(message) {
    super(message);
    this.name = "ProdGuardError";
    this.exitCode = 2;
  }
}

/**
 * Validates LOAD_BASE_URL (or fallback) and refuses production hosts ("or-system-").
 * Returns the normalized origin string without trailing slash.
 */
export function assertSafeLoadTarget(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") {
    throw new ProdGuardError("LOAD_BASE_URL is required (refusing to run without explicit target URL)");
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ProdGuardError(`Invalid LOAD_BASE_URL: ${rawUrl}`);
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new ProdGuardError(`Unsupported protocol in LOAD_BASE_URL: ${parsed.protocol}`);
  }
  if (parsed.hostname.toLowerCase().includes("or-system-")) {
    throw new ProdGuardError(`REFUSED: production host is forbidden for load tests (${parsed.hostname})`);
  }
  return parsed.origin;
}

export function evaluateStageResult(result, targets = LOAD_TARGETS) {
  const failures = [];
  if (result.timedOut) failures.push(`timed out at ${targets.scenarioTimeoutMs}ms`);
  if (result.p95Ms >= targets.p95Ms) failures.push(`p95 ${result.p95Ms}ms >= ${targets.p95Ms}ms`);
  if (result.p99Ms >= targets.p99Ms) failures.push(`p99 ${result.p99Ms}ms >= ${targets.p99Ms}ms`);
  if (result.errorRate >= targets.errorRatePct) failures.push(`errorRate ${result.errorRate}% >= ${targets.errorRatePct}%`);
  return { passed: failures.length === 0, failures };
}
