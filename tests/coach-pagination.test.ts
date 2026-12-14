import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const mockQuery = vi.fn();
vi.mock("../src/lib/session", () => ({
  getSession: async () => ({ uid: "coach-1", role: "coach" }),
}));
vi.mock("@/server/trainee", () => ({
  asUser: async (fn: (db: { query: typeof mockQuery }) => Promise<unknown>) => fn({ query: mockQuery }),
}));

import { coachClientCounts, coachClientPage } from "../src/lib/coach";

describe("coach SQL pagination & aggregates", () => {
  it("queries SQL LIMIT/OFFSET and search parameters without fetching full roster", async () => {
    mockQuery.mockReset();
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: "rel-1", trainee_id: "tr-1", active: true, display_name: "נועה" }],
    });
    const rows = await coachClientPage(
      { filter: "attention", search: "נועה", limit: 25, offset: 50 },
      { query: mockQuery } as never,
    );
    expect(rows).toHaveLength(1);
    const [sql, params] = mockQuery.mock.calls[0]!;
    expect(sql).toContain("limit $3 offset $4");
    expect(sql).toContain("ilike '%' || $2 || '%'");
    expect(params).toEqual([["pain_reported", "checkin_pain", "checkin_low_score"], "נועה", 25, 50]);
  });

  it("computes active and inactive counts in a single aggregate query", async () => {
    mockQuery.mockReset();
    mockQuery.mockResolvedValueOnce({ rows: [{ active: 480, inactive: 20 }] });
    const counts = await coachClientCounts({ query: mockQuery } as never);
    expect(counts).toEqual({ active: 480, inactive: 20, total: 500 });
  });
});
