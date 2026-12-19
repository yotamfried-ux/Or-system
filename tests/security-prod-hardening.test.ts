import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { z } from "zod";
import nextConfig from "../next.config";
import { safeNext } from "../src/lib/auth/next";
import { sessionCookieOptions } from "../src/lib/auth/session";
import {
  checkRateLimit,
  clientKeyFromHeaders,
  rateLimitResponse,
  resetRateLimitBuckets,
} from "../src/lib/security/rate-limit";
import { isSafeRelativePath, safeRedirectPath } from "../src/lib/security/safe-redirect";
import { jsonError, readTextWithLimit } from "../src/lib/security/json-error";

describe("security prod hardening", () => {
  beforeEach(() => {
    resetRateLimitBuckets();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("configures mandatory security headers on all routes and strict CSP on /api/*", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const rules = await nextConfig.headers?.();
    expect(rules).toBeDefined();
    const globalRule = rules?.find((r) => r.source === "/:path*");
    const apiRule = rules?.find((r) => r.source === "/api/:path*");
    expect(globalRule).toBeDefined();
    expect(apiRule).toBeDefined();

    const byKey = Object.fromEntries((globalRule?.headers ?? []).map((h) => [h.key, h.value]));
    expect(byKey["X-Content-Type-Options"]).toBe("nosniff");
    expect(byKey["X-Frame-Options"]).toBe("DENY");
    expect(byKey["Referrer-Policy"]).toBe("same-origin");
    expect(byKey["Strict-Transport-Security"]).toContain("max-age=63072000");

    const apiCsp = apiRule?.headers.find((h) => h.key === "Content-Security-Policy")?.value;
    expect(apiCsp).toContain("default-src 'none'");
    expect(apiCsp).toContain("frame-ancestors 'none'");
  });

  it("enforces HttpOnly, SameSite=lax, and Secure (in prod) on or_session cookie", () => {
    vi.stubEnv("NODE_ENV", "production");
    const expires = new Date(Date.now() + 60_000);
    const opts = sessionCookieOptions(expires);
    expect(opts).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/",
      expires,
    });
  });

  it("rejects open redirects in safeRedirectPath and safeNext", () => {
    const bad = [
      "//evil.com",
      "//evil.com/path",
      "https://evil.com",
      "http://evil.com/login",
      "javascript:alert(1)",
      "/\\evil.com",
      "/%2f/evil.com",
      "/coach/../login",
      "/coach/./settings",
      "",
      "coach/dashboard",
    ];
    for (const target of bad) {
      expect(isSafeRelativePath(target), target).toBe(false);
      expect(safeRedirectPath(target, "/login"), target).toBe("/login");
      expect(safeNext(target, "coach"), target).toBe("/coach");
      expect(safeNext(target, "trainee"), target).toBe("/app");
    }
    expect(safeRedirectPath("/coach/reports", "/login")).toBe("/coach/reports");
    expect(safeNext("/coach/reports", "coach")).toBe("/coach/reports");
    expect(safeNext("/coach/reports", "trainee")).toBe("/app");
  });

  it("rejects extra unknown keys with strict zod schemas (mass assignment guard)", () => {
    const leadSchema = z
      .object({
        id: z.string().uuid(),
        name: z.string().trim().min(2).max(80),
        contactKind: z.enum(["phone", "email"]),
        contact: z.string().trim().min(5).max(254),
        noticeVersion: z.number().int().positive(),
      })
      .strict();

    const ok = leadSchema.safeParse({
      id: "11111111-1111-4111-8111-111111111111",
      name: "Test User",
      contactKind: "email",
      contact: "user@example.com",
      noticeVersion: 1,
    });
    expect(ok.success).toBe(true);

    const extra = leadSchema.safeParse({
      id: "11111111-1111-4111-8111-111111111111",
      name: "Test User",
      contactKind: "email",
      contact: "user@example.com",
      noticeVersion: 1,
      role: "owner",
    });
    expect(extra.success).toBe(false);
  });

  it("enforces per-IP+route rate limit and returns 429 with Retry-After", async () => {
    const cfg = { limit: 3, windowMs: 10_000 };
    const t0 = 1_700_000_000_000;
    expect(checkRateLimit("auth:exchange", "203.0.113.10", cfg, t0).allowed).toBe(true);
    expect(checkRateLimit("auth:exchange", "203.0.113.10", cfg, t0).allowed).toBe(true);
    expect(checkRateLimit("auth:exchange", "203.0.113.10", cfg, t0).allowed).toBe(true);

    const blocked = checkRateLimit("auth:exchange", "203.0.113.10", cfg, t0);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // Different IP or route gets its own bucket.
    expect(checkRateLimit("auth:exchange", "203.0.113.11", cfg, t0).allowed).toBe(true);
    expect(checkRateLimit("auth:signout", "203.0.113.10", cfg, t0).allowed).toBe(true);

    const res = rateLimitResponse(blocked);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe(String(blocked.retryAfterSeconds));
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "rate_limited" });

    // Refills after window passes.
    expect(checkRateLimit("auth:exchange", "203.0.113.10", cfg, t0 + 10_000).allowed).toBe(true);
  });

  it("uses last X-Forwarded-For hop for client key extraction", () => {
    const headers = new Headers({ "x-forwarded-for": "10.0.0.1, 203.0.113.42" });
    expect(clientKeyFromHeaders(headers)).toBe("203.0.113.42");
    expect(clientKeyFromHeaders(new Headers())).toBe("unknown");
    expect(clientKeyFromHeaders(new Headers({ "x-forwarded-for": "bad input!" }))).toBe("unknown");
  });

  it("enforces body byte limit even when Content-Length header is absent", async () => {
    const big = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("a".repeat(200)));
        controller.close();
      },
    });
    const req = new Request("http://localhost/auth/exchange", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: big,
      // @ts-expect-error duplex required by undici for ReadableStream request body
      duplex: "half",
    });
    expect(await readTextWithLimit(req, 128)).toBeNull();

    const small = new Request("http://localhost/auth/exchange", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "abc123",
    });
    expect(await readTextWithLimit(small, 128)).toBe("abc123");
  });

  it("returns sanitized JSON errors without stack traces or DB details", async () => {
    const res = jsonError("relation \"auth.users\" failed\n    at db.query", 400);
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const body = await res.json();
    expect(body).toEqual({ error: "request_failed" });
    expect(JSON.stringify(body)).not.toContain("stack");
    expect(JSON.stringify(body)).not.toContain("auth.users");
  });
});
