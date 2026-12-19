import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
  }
  return {
    Pool: MockPool,
    default: { Pool: MockPool },
  };
});

const { withRequestContext } = await import("../src/lib/cloudsql-client");

describe("withRequestContext", () => {
  beforeAll(() => {
    vi.stubEnv("DATABASE_URL", "postgres://test:test@127.0.0.1:5432/test");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    mockQuery.mockReset();
    mockRelease.mockReset();
    mockConnect.mockClear();
    mockQuery.mockResolvedValue({ rows: [] });
  });

  it("sets per-transaction GUCs, commits, and releases client once on success", async () => {
    const result = await withRequestContext(
      {
        uid: "11111111-1111-4111-8111-111111111111",
        role: "authenticated",
        claims: { sub: "11111111-1111-4111-8111-111111111111", email: "a@b.test" },
      },
      async (client: PoolClient) => {
        await client.query("select 1");
        return "ok";
      },
    );

    expect(result).toBe("ok");
    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledWith();

    const calls = mockQuery.mock.calls.map((call: unknown[]) => [call[0], call[1]]);
    expect(calls).toEqual([
      ["BEGIN", undefined],
      ["SET LOCAL ROLE authenticated", undefined],
      [
        "select set_config('request.jwt.claim.sub', $1, true)",
        ["11111111-1111-4111-8111-111111111111"],
      ],
      [
        "select set_config('request.jwt.claim.role', $1, true)",
        ["authenticated"],
      ],
      [
        "select set_config('request.jwt.claims', $1, true)",
        [JSON.stringify({ sub: "11111111-1111-4111-8111-111111111111", email: "a@b.test" })],
      ],
      ["select 1", undefined],
      ["COMMIT", undefined],
    ]);
  });

  it("rolls back, rethrows original error, and releases client once when fn throws", async () => {
    const originalError = new Error("query failed");

    await expect(
      withRequestContext(
        { uid: null, role: "anon" },
        async () => {
          throw originalError;
        },
      ),
    ).rejects.toBe(originalError);

    const sqlStatements = mockQuery.mock.calls.map((call: unknown[]) => call[0]);
    expect(sqlStatements).toContain("BEGIN");
    expect(sqlStatements).toContain("ROLLBACK");
    expect(sqlStatements).not.toContain("COMMIT");
    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledWith();
  });

  it("rethrows original error and discards client once when both fn and ROLLBACK throw", async () => {
    const originalError = new Error("fn boom");
    const rollbackError = new Error("rollback boom");

    mockQuery.mockImplementation(async (sql: unknown) => {
      if (sql === "ROLLBACK") {
        throw rollbackError;
      }
      return { rows: [] };
    });

    await expect(
      withRequestContext(
        { uid: "22222222-2222-4222-8222-222222222222", role: "authenticated" },
        async () => {
          throw originalError;
        },
      ),
    ).rejects.toBe(originalError);

    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledWith(true);
  });

  it("rejects with database_not_configured on first DB use when env is unset", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("CLOUD_SQL_DATABASE_URL", "");
    vi.resetModules();
    const fresh = await import("../src/lib/cloudsql-client");
    await expect(
      fresh.withRequestContext({ uid: null, role: "anon" }, async () => "unreachable"),
    ).rejects.toThrow("database_not_configured");
  });
});
