import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockQuery } = vi.hoisted(() => ({ mockQuery: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cloudsql-client", () => ({
  pool: { query: mockQuery },
}));

const { GET, HEAD, dynamic } = await import("../../src/app/api/health/route");
const { GET: GET_V1 } = await import("../../src/app/api/v1/health/route");

describe("/api/health", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T08:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("exports force-dynamic", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("returns 200 ok with ISO time and no-store when db responds", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ "?column?": 1 }] });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const body = await res.json();
    expect(body).toEqual({
      status: "ok",
      db: "ok",
      time: "2026-12-19T08:00:00.000Z",
    });
    expect(mockQuery).toHaveBeenCalledWith("SELECT 1");
  });

  it("returns 503 degraded without leaking error details when db fails", async () => {
    mockQuery.mockRejectedValueOnce(new Error("ECONNREFUSED db-internal.local:5432"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ status: "degraded", db: "down" });
    expect(text).not.toContain("ECONNREFUSED");
    expect(text).not.toContain("db-internal");
    expect(text).not.toContain("5432");
  });

  it("returns 503 degraded when db query exceeds 2s timeout", async () => {
    mockQuery.mockImplementationOnce(() => new Promise(() => {}));
    const pending = GET();
    await vi.advanceTimersByTimeAsync(2_000);
    const res = await pending;
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "degraded", db: "down" });
  });

  it("supports HEAD with matching status and no body", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ "?column?": 1 }] });
    const okRes = await HEAD();
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("private, no-store");
    expect(await okRes.text()).toBe("");

    mockQuery.mockRejectedValueOnce(new Error("down"));
    const downRes = await HEAD();
    expect(downRes.status).toBe(503);
    expect(await downRes.text()).toBe("");
  });

  it("delegates /api/v1/health?ready=1 to the shared health check", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ "?column?": 1 }] });
    const res = await GET_V1(new Request("https://example.test/api/v1/health?ready=1"));
    expect(res.status).toBe(200);
    expect(mockQuery).toHaveBeenCalledWith("SELECT 1");

    mockQuery.mockRejectedValueOnce(new Error("boom"));
    const down = await GET_V1(new Request("https://example.test/api/v1/health?ready=1"));
    expect(down.status).toBe(503);
  });
});
