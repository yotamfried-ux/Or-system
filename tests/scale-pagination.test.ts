import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockQuery = vi.fn();
const mockFromCalls: Array<{
  table: string;
  ops: Array<{ op: string; args: unknown[] }>;
}> = [];

function makeChain(table: string) {
  const ops: Array<{ op: string; args: unknown[] }> = [];
  const record = { table, ops };
  mockFromCalls.push(record);
  const chain: Record<string, unknown> = {
    select: (...args: unknown[]) => { ops.push({ op: "select", args }); return chain; },
    eq: (...args: unknown[]) => { ops.push({ op: "eq", args }); return chain; },
    lt: (...args: unknown[]) => { ops.push({ op: "lt", args }); return chain; },
    in: (...args: unknown[]) => { ops.push({ op: "in", args }); return chain; },
    order: (...args: unknown[]) => { ops.push({ op: "order", args }); return chain; },
    limit: (...args: unknown[]) => {
      ops.push({ op: "limit", args });
      return Promise.resolve({ data: [], error: null });
    },
  };
  return chain;
}

vi.mock("../src/lib/session", () => ({
  getSession: async () => ({ uid: "coach-1", role: "coach" }),
}));

vi.mock("@/server/trainee", () => ({
  asUser: async (fn: (db: { query: typeof mockQuery }) => Promise<unknown>) => fn({ query: mockQuery }),
}));

vi.mock("../src/lib/db/server", () => ({
  requestDb: async () => ({
    from: (table: string) => makeChain(table),
  }),
}));

vi.mock("pg", () => {
  class MockPool {
    options: unknown;
    constructor(opts: unknown) { this.options = opts; }
    connect = vi.fn();
  }
  return { Pool: MockPool, default: { Pool: MockPool } };
});

import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  attentionQueue,
  clampLimit,
  clampOffset,
  coachClientPage,
  coachClients,
  todayAgenda,
} from "../src/lib/coach";
import { clientRows } from "../src/lib/clients";
import { loadInbox, loadThread } from "../src/lib/chat";
import { loadWorkout } from "../src/lib/workout/load";
import {
  DEFAULT_PG_CONNECTION_TIMEOUT_MS,
  DEFAULT_PG_IDLE_TIMEOUT_MS,
  DEFAULT_PG_POOL_MAX,
  DEFAULT_PG_STATEMENT_TIMEOUT_MS,
  MAX_PG_POOL_MAX,
  resolvePoolConfig,
} from "../src/lib/cloudsql-client";

describe("scale pagination helpers", () => {
  it("clamps limit and offset safely", () => {
    expect(DEFAULT_PAGE_LIMIT).toBe(50);
    expect(MAX_PAGE_LIMIT).toBe(200);
    expect(clampLimit(undefined)).toBe(50);
    expect(clampLimit(0)).toBe(1);
    expect(clampLimit(-10)).toBe(1);
    expect(clampLimit(9999)).toBe(200);
    expect(clampLimit(42.9)).toBe(42);
    expect(clampLimit(Number.NaN)).toBe(50);
    expect(clampOffset(undefined)).toBe(0);
    expect(clampOffset(-5)).toBe(0);
    expect(clampOffset(12.7)).toBe(12);
    expect(clampOffset(Number.NaN)).toBe(0);
  });
});

describe("scale query bounds & scoping", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockFromCalls.length = 0;
  });

  it("bounds coachClients with default 50 and max 200", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await coachClients({ query: mockQuery } as never);
    expect(mockQuery.mock.calls[0]?.[0]).toContain("limit $1 offset $2");
    expect(mockQuery.mock.calls[0]?.[1]).toEqual([50, 0]);

    mockQuery.mockReset();
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await coachClients({ query: mockQuery } as never, { limit: 1000, offset: -5 });
    expect(mockQuery.mock.calls[0]?.[1]).toEqual([200, 0]);
  });

  it("clamps coachClientPage limit to MAX_PAGE_LIMIT (200)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await coachClientPage({ limit: 500, offset: 10 }, { query: mockQuery } as never);
    const [sql, params] = mockQuery.mock.calls[0]!;
    expect(sql).toContain("limit $1 offset $2");
    expect(params).toEqual([200, 10]);
  });

  it("bounds attentionQueue memberships and todayAgenda queries to 200", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [] }) // notifications
      .mockResolvedValueOnce({ rows: [] }); // memberships
    await attentionQueue([], { query: mockQuery } as never);
    const memCall = mockQuery.mock.calls.find((c) => String(c[0]).includes("from memberships"));
    expect(memCall?.[0]).toContain("order by ends_on asc limit $3");
    expect(memCall?.[1]?.[2]).toBe(200);

    mockQuery.mockReset();
    mockQuery
      .mockResolvedValueOnce({ rows: [] }) // calendar_workouts
      .mockResolvedValueOnce({ rows: [] }); // group_sessions
    await todayAgenda([], { query: mockQuery } as never);
    const calCall = mockQuery.mock.calls.find((c) => String(c[0]).includes("from calendar_workouts"));
    const grpCall = mockQuery.mock.calls.find((c) => String(c[0]).includes("from group_sessions"));
    expect(calCall?.[0]).toContain("limit $4");
    expect(calCall?.[1]?.[3]).toBe(200);
    expect(grpCall?.[0]).toContain("limit $4");
    expect(grpCall?.[1]?.[3]).toBe(200);
  });

  it("scopes clientRows notifications and checkin_schedules to requested relationship ids", async () => {
    mockQuery.mockResolvedValue({ rows: [] });
    await clientRows(
      [{ relationshipId: "rel-1", traineeId: "tr-1", name: "Test", active: true }],
      { query: mockQuery } as never,
    );
    const notesCall = mockQuery.mock.calls.find((c) => String(c[0]).includes("from notifications"));
    const schedCall = mockQuery.mock.calls.find((c) => String(c[0]).includes("from checkin_schedules"));
    expect(notesCall?.[0]).toContain("relationship_id = any($2::uuid[])");
    expect(notesCall?.[1]?.[1]).toEqual(["rel-1"]);
    expect(schedCall?.[0]).toContain("relationship_id = any($1::uuid[]) or relationship_id is null");
    expect(schedCall?.[1]).toEqual([["rel-1"]]);
  });

  it("clamps loadThread (with cursor) and loadInbox to MAX_PAGE_LIMIT", async () => {
    await loadThread("rel-1", "u-1", 5000, { before: "2026-12-01T00:00:00Z" });
    const threadCall = mockFromCalls[0]!;
    expect(threadCall.ops.find((o) => o.op === "lt")?.args).toEqual(["created_at", "2026-12-01T00:00:00Z"]);
    expect(threadCall.ops.find((o) => o.op === "limit")?.args).toEqual([200]);

    const manyIds = Array.from({ length: 250 }, (_, i) => `rel-${i}`);
    await loadInbox(manyIds, "u-1", 500);
    const inboxCall = mockFromCalls[1]!;
    expect((inboxCall.ops.find((o) => o.op === "in")?.args[1] as string[]).length).toBe(200);
    expect(inboxCall.ops.find((o) => o.op === "limit")?.args).toEqual([200]);
  });

  it("batches prior_exercise_performance_v1 in loadWorkout (no N+1)", async () => {
    const items = Array.from({ length: 5 }, (_, i) => ({
      id: `item-${i}`,
      group_order: i,
      exercise_order: 0,
      group_type: "regular",
      kind: "prescribed",
      exercise_id: `ex-${i}`,
      prescribed_exercise_id: `ex-${i}`,
      display_name: `Ex ${i}`,
      instructions: "",
    }));

    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes("from workout_sessions")) {
        return { rows: [{ id: "sess-1", state: "active", revision: 1, relationship_id: "rel-1" }] };
      }
      if (sql.includes("from workout_items")) return { rows: items };
      if (sql.includes("prior_exercise_performance_v1")) {
        return {
          rows: [
            { item_id: "item-0", past_at: "2026-12-01T10:00:00Z", set_ordinal: 1, weight_kg: 50, reps: 10 },
            { item_id: "item-3", past_at: "2026-12-02T10:00:00Z", set_ordinal: 1, weight_kg: 60, reps: 8 },
          ],
        };
      }
      return { rows: [] };
    });

    const loaded = await loadWorkout("cal-1");
    expect("items" in loaded).toBe(true);
    const priorCalls = mockQuery.mock.calls.filter((c) => String(c[0]).includes("prior_exercise_performance_v1"));
    expect(priorCalls).toHaveLength(1);
    expect(priorCalls[0]?.[0]).toContain("unnest($2::uuid[])");
    expect(priorCalls[0]?.[1]).toEqual(["sess-1", items.map((x) => x.id)]);
    if ("items" in loaded) {
      expect(loaded.items[0]?.previous?.sets[0]).toEqual({ ordinal: 1, weightKg: 50, reps: 10 });
      expect(loaded.items[1]?.previous).toBeNull();
      expect(loaded.items[3]?.previous?.sets[0]).toEqual({ ordinal: 1, weightKg: 60, reps: 8 });
    }
  });
});

describe("cloudsql pool sizing", () => {
  it("uses safe defaults for db-f1-micro (~25 max_connections, 5 reserved)", () => {
    const cfg = resolvePoolConfig({});
    expect(cfg.max).toBe(DEFAULT_PG_POOL_MAX);
    expect(cfg.max).toBe(4);
    expect(cfg.idleTimeoutMillis).toBe(DEFAULT_PG_IDLE_TIMEOUT_MS);
    expect(cfg.connectionTimeoutMillis).toBe(DEFAULT_PG_CONNECTION_TIMEOUT_MS);
    expect(cfg.statement_timeout).toBe(DEFAULT_PG_STATEMENT_TIMEOUT_MS);
    // Staging maxScale=3, Prod maxScale=5
    expect(3 * (cfg.max ?? 0)).toBeLessThanOrEqual(25 - 5);
    expect(5 * (cfg.max ?? 0)).toBeLessThanOrEqual(25 - 5);
  });

  it("respects env overrides and clamps invalid/oversized values", () => {
    const custom = resolvePoolConfig({
      PG_POOL_MAX: "6",
      PG_IDLE_TIMEOUT_MS: "15000",
      PG_CONNECTION_TIMEOUT_MS: "3000",
      PG_STATEMENT_TIMEOUT_MS: "8000",
    });
    expect(custom.max).toBe(6);
    expect(custom.idleTimeoutMillis).toBe(15_000);
    expect(custom.connectionTimeoutMillis).toBe(3_000);
    expect(custom.statement_timeout).toBe(8_000);

    const clamped = resolvePoolConfig({
      PG_POOL_MAX: "999",
      PG_STATEMENT_TIMEOUT_MS: "50",
    });
    expect(clamped.max).toBe(MAX_PG_POOL_MAX);
    expect(clamped.statement_timeout).toBe(1_000);

    const fallback = resolvePoolConfig({
      PG_POOL_MAX: "not-a-number",
      PG_IDLE_TIMEOUT_MS: "-10",
    });
    expect(fallback.max).toBe(DEFAULT_PG_POOL_MAX);
    expect(fallback.idleTimeoutMillis).toBe(DEFAULT_PG_IDLE_TIMEOUT_MS);
  });
});
