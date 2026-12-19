import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PoolClient } from "pg";

const { mockQuery, mockRelease, mockConnect } = vi.hoisted(() => {
  vi.stubEnv("DATABASE_URL", "postgres://test:test@127.0.0.1:5432/test");
  const mockQuery = vi.fn();
  const mockRelease = vi.fn();
  const mockConnect = vi.fn(async () => ({
    query: mockQuery,
    release: mockRelease,
  }));
  return { mockQuery, mockRelease, mockConnect };
});

vi.mock("server-only", () => ({}));
vi.mock("pg", () => {
  class MockPool {
    connect = mockConnect;
    query = mockQuery;
  }
  return { Pool: MockPool, default: { Pool: MockPool } };
});

const { signSessionCookie, verifySessionCookie } = await import("../../src/lib/auth/session");
const { hashPassword, verifyPassword } = await import("../../src/lib/auth/password");
const { withRequestContext } = await import("../../src/lib/cloudsql-client");
const { revokeSession } = await import("../../src/lib/auth/db");

describe("auth shim qualification", () => {
  let prevSecret: string | undefined;

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    prevSecret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = "test-session-secret-0123456789abcdef";
  });

  afterEach(() => {
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
  });

  describe("session cookie HMAC & expiry", () => {
    it("accepts a freshly signed valid cookie", () => {
      const expiresAt = new Date(Date.now() + 60_000);
      const token = signSessionCookie("sess-123", expiresAt);
      const verified = verifySessionCookie(token);
      expect(verified).not.toBeNull();
      expect(verified?.sessionId).toBe("sess-123");
      expect(verified?.expiresAt.getTime()).toBe(expiresAt.getTime());
    });

    it("rejects HMAC signature tampering", () => {
      const token = signSessionCookie("sess-123", new Date(Date.now() + 60_000));
      const [id, exp, sig] = token.split(".");
      const flipped = `${sig[0] === "a" ? "b" : "a"}${sig.slice(1)}`;
      expect(verifySessionCookie(`${id}.${exp}.${flipped}`)).toBeNull();
      expect(verifySessionCookie(`other-id.${exp}.${sig}`)).toBeNull();
      expect(verifySessionCookie(`${id}.${Number(exp) + 1000}.${sig}`)).toBeNull();
    });

    it("rejects expired session cookies", () => {
      const expired = signSessionCookie("sess-exp", new Date(Date.now() - 1_000));
      expect(verifySessionCookie(expired)).toBeNull();
    });

    it("rejects malformed cookies and missing secret", () => {
      expect(verifySessionCookie(null)).toBeNull();
      expect(verifySessionCookie("")).toBeNull();
      expect(verifySessionCookie("only.two")).toBeNull();
      expect(verifySessionCookie("a.notnum." + "0".repeat(64))).toBeNull();
      expect(verifySessionCookie("a.12345.short")).toBeNull();
      delete process.env.SESSION_SECRET;
      expect(() => signSessionCookie("s", new Date(Date.now() + 1000))).toThrow();
    });
  });

  describe("withRequestContext transaction-local GUC isolation", () => {
    it("sets role and auth.uid/auth.role GUCs with is_local=true inside BEGIN/COMMIT", async () => {
      mockQuery.mockResolvedValue({ rows: [] });
      await withRequestContext(
        { uid: "user-1", role: "authenticated", claims: { email: "u@example.test" } },
        async (client: PoolClient) => {
          await client.query("SELECT auth.uid()");
        },
      );

      const calls = mockQuery.mock.calls.map(([sql, params]) => ({ sql, params }));
      expect(calls[0].sql).toBe("BEGIN");
      expect(calls[1].sql).toBe("SET LOCAL ROLE authenticated");
      expect(calls[2]).toEqual({
        sql: "select set_config('request.jwt.claim.sub', $1, true)",
        params: ["user-1"],
      });
      expect(calls[3]).toEqual({
        sql: "select set_config('request.jwt.claim.role', $1, true)",
        params: ["authenticated"],
      });
      expect(calls[4]).toEqual({
        sql: "select set_config('request.jwt.claims', $1, true)",
        params: [JSON.stringify({ email: "u@example.test" })],
      });
      expect(calls[5].sql).toBe("SELECT auth.uid()");
      expect(calls[6].sql).toBe("COMMIT");
      expect(mockRelease).toHaveBeenCalledWith();
    });

    it("does not leak identity across sequential pooled requests", async () => {
      mockQuery.mockResolvedValue({ rows: [] });
      await withRequestContext({ uid: "user-A", role: "authenticated" }, async () => "A");
      await withRequestContext({ uid: null, role: "anon" }, async () => "B");

      const subCalls = mockQuery.mock.calls.filter(([sql]) =>
        String(sql).includes("request.jwt.claim.sub"),
      );
      expect(subCalls[0][1]).toEqual(["user-A"]);
      expect(subCalls[1][1]).toEqual([""]);
      const roleCalls = mockQuery.mock.calls.filter(([sql]) =>
        String(sql).includes("request.jwt.claim.role"),
      );
      expect(roleCalls[0][1]).toEqual(["authenticated"]);
      expect(roleCalls[1][1]).toEqual(["anon"]);
    });

    it("rolls back on callback error and discards connection if ROLLBACK fails", async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        if (sql === "ROLLBACK") throw new Error("connection lost");
        return { rows: [] };
      });

      await expect(
        withRequestContext({ uid: "u", role: "authenticated" }, async () => {
          throw new Error("boom");
        }),
      ).rejects.toThrow("boom");

      expect(mockRelease).toHaveBeenCalledWith(true);
    });
  });

  describe("password verification (scrypt + timingSafeEqual)", () => {
    it("verifies matching password and rejects wrong password", async () => {
      const stored = await hashPassword("StrongPass123!");
      expect(await verifyPassword("StrongPass123!", stored)).toBe(true);
      expect(await verifyPassword("WrongPass123!", stored)).toBe(false);
    });

    it("rejects malformed hashes without throwing", async () => {
      expect(await verifyPassword("abc", "")).toBe(false);
      expect(await verifyPassword("abc", "nocolon")).toBe(false);
      expect(await verifyPassword("abc", "zz:zz")).toBe(false);
      expect(await verifyPassword("abc", "00:00")).toBe(false);
    });
  });

  describe("idempotent signout & double confirm token", () => {
    it("revokeSession is idempotent even when session row is already revoked", async () => {
      mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });
      await expect(revokeSession("already-gone")).resolves.toBeUndefined();
      await expect(revokeSession("already-gone")).resolves.toBeUndefined();
      const revokeCalls = mockQuery.mock.calls.filter(([sql]) =>
        String(sql).toLowerCase().includes("update auth.sessions"),
      );
      expect(revokeCalls).toHaveLength(2);
      expect(revokeCalls[0][1]).toEqual(["already-gone"]);
      expect(String(revokeCalls[0][0]).toLowerCase()).toContain("revoked_at is null");
    });

    it("verify confirm route rejects a reused token (second call returns 400)", async () => {
      vi.resetModules();
      const completeRegistration = vi
        .fn()
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);
      vi.doMock("@/server/auth", () => ({
        sameOrigin: () => true,
        requestIdentity: async () => ({
          registration: { completeRegistration },
        }),
      }));
      vi.doMock("@/server/registration", () => ({
        registrationGate: async () => ({ open: true }),
      }));
      const { POST } = await import("../../src/app/auth/verify/confirm/route");
      const req = () =>
        new Request("https://or.example.test/auth/verify/confirm", {
          method: "POST",
          headers: { "content-type": "text/plain", "content-length": "10" },
          body: "tok1234567",
        });

      expect((await POST(req())).status).toBe(204);
      expect((await POST(req())).status).toBe(400);
      expect(completeRegistration).toHaveBeenCalledTimes(2);
      vi.doUnmock("@/server/auth");
      vi.doUnmock("@/server/registration");
    });
  });
});
