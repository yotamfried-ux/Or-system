import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockQuery } = vi.hoisted(() => {
  const mockQuery = vi.fn();
  return { mockQuery };
});

vi.mock("server-only", () => ({}));
vi.mock("../src/lib/cloudsql-client", () => ({
  withRequestContext: (_:unknown, fn:(client:unknown)=>unknown) => fn({query:mockQuery}),
}));

const { findUserByEmail, createSession, getProfileRole } = await import(
  "../src/lib/auth/db"
);

describe("auth/db", () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  describe("findUserByEmail", () => {
    it("returns mapped user record when a row matches", async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          {
            id: "user-123",
            email: "coach@example.com",
            password_hash: "salt:hash",
            email_confirmed_at: "2026-11-29T10:00:00.000Z",
            banned_until: null,
            deleted_at: null,
          },
        ],
      });

      const user = await findUserByEmail("  coach@example.com  ");

      expect(mockQuery).toHaveBeenCalledTimes(1);
      const [sql, params] = mockQuery.mock.calls[0];
      expect(sql).toContain("from auth.users");
      expect(sql).toContain("lower(email) = lower($1)");
      expect(params).toEqual(["coach@example.com"]);
      expect(user).toEqual({
        id: "user-123",
        email: "coach@example.com",
        passwordHash: "salt:hash",
        emailConfirmedAt: new Date("2026-11-29T10:00:00.000Z"),
        bannedUntil: null,
        deletedAt: null,
      });
    });

    it("returns null when no user row matches", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const user = await findUserByEmail("missing@example.com");

      expect(user).toBeNull();
    });
  });

  describe("createSession", () => {
    it("inserts into auth.sessions with parameterized userId and expiresAt", async () => {
      const expiresAt = new Date("2026-12-31T23:59:59.000Z");
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: "sess-456", not_after: expiresAt.toISOString() }],
      });

      const session = await createSession("user-123", expiresAt);

      expect(mockQuery).toHaveBeenCalledTimes(1);
      const [sql, params] = mockQuery.mock.calls[0];
      expect(sql).toContain("insert into auth.sessions");
      expect(params).toEqual(["user-123", expiresAt]);
      expect(session).toEqual({
        id: "sess-456",
        expiresAt,
      });
    });

    it("uses a future default expiresAt when omitted", async () => {
      const before = Date.now();
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: "sess-789", not_after: null }],
      });

      const session = await createSession("user-123");

      const [, params] = mockQuery.mock.calls[0];
      expect(params[0]).toBe("user-123");
      expect(params[1]).toBeInstanceOf(Date);
      expect((params[1] as Date).getTime()).toBeGreaterThan(before);
      expect(session.id).toBe("sess-789");
      expect(session.expiresAt).toEqual(params[1]);
    });
  });

  describe("getProfileRole", () => {
    it("returns role string when profile exists", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ role: "coach" }] });

      const role = await getProfileRole("user-123", "session");

      expect(mockQuery).toHaveBeenCalledTimes(1);
      const [sql, params] = mockQuery.mock.calls[0];
      expect(sql).toContain("from public.profiles");
      expect(params).toEqual(["user-123"]);
      expect(role).toBe("coach");
    });

    it("returns null when profile does not exist", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const role = await getProfileRole("missing-user", "session");

      expect(role).toBeNull();
    });
  });
});
