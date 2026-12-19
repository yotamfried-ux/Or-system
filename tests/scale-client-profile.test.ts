import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockQuery = vi.fn();
const mockGetSession = vi.fn();
const mockFromCalls: Array<{
  table: string;
  ops: Array<{ op: string; args: unknown[] }>;
}> = [];
const mockResponses: Record<string, unknown> = {};

function makeChain(table: string) {
  const ops: Array<{ op: string; args: unknown[] }> = [];
  const record = { table, ops };
  mockFromCalls.push(record);
  const resolve = () => Promise.resolve({ data: mockResponses[table] ?? [], error: null });
  const chain: Record<string, unknown> = {
    select: (...args: unknown[]) => { ops.push({ op: "select", args }); return chain; },
    eq: (...args: unknown[]) => { ops.push({ op: "eq", args }); return chain; },
    in: (...args: unknown[]) => { ops.push({ op: "in", args }); return chain; },
    is: (...args: unknown[]) => { ops.push({ op: "is", args }); return chain; },
    gte: (...args: unknown[]) => { ops.push({ op: "gte", args }); return chain; },
    lt: (...args: unknown[]) => { ops.push({ op: "lt", args }); return chain; },
    order: (...args: unknown[]) => { ops.push({ op: "order", args }); return chain; },
    limit: (...args: unknown[]) => { ops.push({ op: "limit", args }); return chain; },
    maybeSingle: () => { ops.push({ op: "maybeSingle", args: [] }); return resolve(); },
    then: (onFulfilled: (v: unknown) => unknown, onRejected: (e: unknown) => unknown) => resolve().then(onFulfilled, onRejected),
  };
  return chain;
}

vi.mock("@/server/trainee", () => ({
  asUser: (fn: (client: { query: typeof mockQuery }) => Promise<unknown>) => fn({ query: mockQuery }),
}));

vi.mock("@/lib/session", () => ({
  getSession: (...args: unknown[]) => mockGetSession(...args),
}));

vi.mock("@/lib/db/server", () => ({
  requestDb: () => Promise.resolve({
    from: (table: string) => makeChain(table),
    rpc: () => Promise.resolve({ data: { active: true }, error: null }),
  }),
}));

import { coachClientById } from "@/lib/coach";
import { loadClientProfile, PROFILE_ASSIGNMENTS_LIMIT, PROFILE_NOTIFICATIONS_LIMIT } from "@/lib/client-profile";

describe("coachClientById (single-row lookup)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFromCalls.length = 0;
  });

  it("returns null without querying when unauthenticated", async () => {
    mockGetSession.mockResolvedValue(null);
    const res = await coachClientById("coach-1", "rel-1");
    expect(res).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("fails closed when session.userId !== coachId", async () => {
    mockGetSession.mockResolvedValue({ userId: "coach-2", role: "coach" });
    const res = await coachClientById("coach-1", "rel-1");
    expect(res).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("queries a single row scoped by coach_id and relationship id with LIMIT 1", async () => {
    mockGetSession.mockResolvedValue({ userId: "coach-1", role: "coach" });
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: "rel-1", trainee_id: "trainee-1", active: true, display_name: "Dana" }],
    });
    const res = await coachClientById("coach-1", "rel-1");
    expect(res).toEqual({
      relationshipId: "rel-1",
      traineeId: "trainee-1",
      name: "Dana",
      active: true,
    });
    expect(mockQuery).toHaveBeenCalledTimes(1);
    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toMatch(/where ct\.coach_id = \$1 and ct\.id = \$2/i);
    expect(sql).toMatch(/limit 1/i);
    expect(params).toEqual(["coach-1", "rel-1"]);
  });

  it("returns null when relationship is not found", async () => {
    mockGetSession.mockResolvedValue({ userId: "coach-1", role: "coach" });
    mockQuery.mockResolvedValueOnce({ rows: [] });
    expect(await coachClientById("coach-1", "missing")).toBeNull();
  });
});

describe("loadClientProfile (scale fixes)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFromCalls.length = 0;
    for (const k of Object.keys(mockResponses)) delete mockResponses[k];
  });

  it("uses single-row client lookup, caps notifications/assignments, and batches program_versions", async () => {
    mockGetSession.mockResolvedValue({ userId: "coach-1", role: "coach" });
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: "rel-1", trainee_id: "trainee-1", active: true, display_name: "Noa" }],
    });
    mockResponses.program_assignments = [
      { id: "a1", program_id: "p1", program_version: 1, assigned_at: "2026-12-01T00:00:00Z" },
      { id: "a2", program_id: "p2", program_version: 2, assigned_at: "2026-12-02T00:00:00Z" },
      { id: "a3", program_id: "p1", program_version: 2, assigned_at: "2026-12-03T00:00:00Z" },
    ];
    mockResponses.programs = [
      { id: "p1", name: "Strength" },
      { id: "p2", name: "Mobility" },
    ];
    mockResponses.program_versions = [
      { program_id: "p1", version: 1, workouts: [{ key: "A", name: "Upper A" }] },
      { program_id: "p1", version: 2, workouts: [{ key: "B", name: "Lower B" }] },
      { program_id: "p2", version: 2, workouts: [{ key: "M", name: "Flow M" }] },
    ];

    const profile = await loadClientProfile("rel-1");
    expect(profile).not.toBeNull();
    expect(profile?.client.relationshipId).toBe("rel-1");
    expect(profile?.assignments.map((a) => a.workouts[0]?.name)).toEqual(["Upper A", "Flow M", "Lower B"]);

    // Single-row lookup, not full roster scan
    expect(mockQuery).toHaveBeenCalledTimes(1);
    expect(mockQuery.mock.calls[0][0]).toMatch(/limit 1/i);

    // Bounded notifications & program_assignments
    const notifCall = mockFromCalls.find((c) => c.table === "notifications");
    expect(notifCall?.ops.find((o) => o.op === "limit")?.args).toEqual([PROFILE_NOTIFICATIONS_LIMIT]);
    const assignCall = mockFromCalls.find((c) => c.table === "program_assignments");
    expect(assignCall?.ops.find((o) => o.op === "limit")?.args).toEqual([PROFILE_ASSIGNMENTS_LIMIT]);

    // Batched program_versions (1 query, not 3)
    const versionCalls = mockFromCalls.filter((c) => c.table === "program_versions");
    expect(versionCalls).toHaveLength(1);
    const inOps = versionCalls[0].ops.filter((o) => o.op === "in");
    expect(inOps.map((o) => o.args[0])).toEqual(["program_id", "version"]);
  });
});
