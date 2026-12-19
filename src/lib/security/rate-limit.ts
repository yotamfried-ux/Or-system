export type RateLimitConfig = {
  /** Maximum requests allowed in the bucket capacity. */
  limit: number;
  /** Refill window in milliseconds. */
  windowMs: number;
};

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
};

type Bucket = {
  tokens: number;
  lastRefill: number;
};

const MAX_BUCKETS = 10_000;
const buckets = new Map<string, Bucket>();

/**
 * Extracts a safe client identifier from request headers using the last
 * X-Forwarded-For hop (matching Cloud Run's Google front end semantics).
 */
export function clientKeyFromHeaders(headers: Headers): string {
  const hops = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);
  const last = hops.at(-1);
  return last && last.length <= 64 && /^[0-9a-fA-F.:]+$/.test(last)
    ? last
    : "unknown";
}

function pruneBuckets(now: number, maxAgeMs: number): void {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [key, bucket] of buckets) {
    if (now - bucket.lastRefill > maxAgeMs) {
      buckets.delete(key);
    }
  }
  if (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey !== undefined) buckets.delete(oldestKey);
  }
}

/**
 * Per-instance in-memory token bucket rate limiter keyed by `<route>:<ip>`.
 * Note: state is local to each Node.js process/instance (not shared across
 * Cloud Run horizontal replicas).
 */
export function checkRateLimit(
  route: string,
  clientKey: string,
  config: RateLimitConfig,
  now = Date.now(),
): RateLimitResult {
  const key = `${route}:${clientKey}`;
  const refillRatePerMs = config.limit / config.windowMs;
  pruneBuckets(now, config.windowMs * 2);

  const existing = buckets.get(key);
  let tokens: number;
  if (!existing) {
    tokens = config.limit;
  } else {
    const elapsed = Math.max(0, now - existing.lastRefill);
    tokens = Math.min(config.limit, existing.tokens + elapsed * refillRatePerMs);
  }

  if (tokens < 1) {
    const waitMs = Math.ceil((1 - tokens) / refillRatePerMs);
    const resetAt = now + waitMs;
    buckets.set(key, { tokens, lastRefill: now });
    return {
      allowed: false,
      remaining: 0,
      resetAt,
      retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
    };
  }

  tokens -= 1;
  buckets.set(key, { tokens, lastRefill: now });
  const resetAt = now + Math.ceil((config.limit - tokens) / refillRatePerMs);
  return {
    allowed: true,
    remaining: Math.floor(tokens),
    resetAt,
    retryAfterSeconds: 0,
  };
}

/** Clears all buckets (for deterministic unit tests). */
export function resetRateLimitBuckets(): void {
  buckets.clear();
}

/** Builds a 429 Response with Retry-After and no-store cache control. */
export function rateLimitResponse(result: RateLimitResult): Response {
  return new Response(JSON.stringify({ error: "rate_limited" }), {
    status: 429,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Retry-After": String(result.retryAfterSeconds),
    },
  });
}
