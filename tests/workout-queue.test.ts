import { describe, expect, it } from "vitest";
import { WorkoutQueue, type QueueStorage, type QueuedOp, type SendResult } from "../src/lib/workout/queue";

function memoryStorage(): QueueStorage & { data: Map<string, QueuedOp[]>; failNext?: boolean } {
  const s = {
    data: new Map<string, QueuedOp[]>(),
    failNext: false,
    load: (id: string) => structuredClone(s.data.get(id) ?? []),
    save: (id: string, ops: QueuedOp[]) => { if (s.failNext) { s.failNext = false; throw new Error("quota"); } s.data.set(id, structuredClone(ops)); },
  };
  return s;
}
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

describe("WorkoutQueue", () => {
  it("persists before reporting and survives a reload", () => {
    const storage = memoryStorage();
    const q = new WorkoutQueue("s1", 3, async () => ({ kind: "offline" }), storage, uuid);
    q.enqueue({ type: "set", item_id: "i1", ordinal: 1, completed: true });
    const reloaded = new WorkoutQueue("s1", 3, async () => ({ kind: "offline" }), storage, uuid);
    expect(reloaded.pending).toBe(1);
  });

  it("does not claim a local save when storage fails", () => {
    const storage = memoryStorage();
    const q = new WorkoutQueue("s1", 0, async () => ({ kind: "offline" }), storage, uuid);
    storage.failNext = true;
    expect(() => q.enqueue({ type: "set", item_id: "i1", ordinal: 1, completed: true })).toThrow();
    expect(q.pending).toBe(0);
  });

  it("sends in order, fixes base revision at first send and replays the same id after going offline", async () => {
    const storage = memoryStorage();
    const sent: { opId: string; base: number | null }[] = [];
    let online = false;
    let rev = 5;
    const send = async (op: QueuedOp): Promise<SendResult> => {
      sent.push({ opId: op.opId, base: op.baseRevision });
      if (!online) return { kind: "offline" };
      rev += 1;
      return { kind: "accepted", receipt: { operation_id: op.opId, session_id: "s1", revision: rev, state: "active" } };
    };
    const q = new WorkoutQueue("s1", 5, send, storage, uuid);
    const a = q.enqueue({ type: "set", item_id: "i1", ordinal: 1, completed: true });
    const b = q.enqueue({ type: "set", item_id: "i1", ordinal: 2, completed: true });
    const first = await q.flush();
    expect(first.stoppedBy?.kind).toBe("offline");
    expect(q.pending).toBe(2);
    online = true;
    const second = await q.flush();
    expect(second.accepted.map((r) => r.operation_id)).toEqual([a.opId, b.opId]);
    // the retried first op kept its id and its original base revision
    expect(sent.filter((s) => s.opId === a.opId).map((s) => s.base)).toEqual([5, 5]);
    // the second op is based on the revision returned by the first
    expect(sent.find((s) => s.opId === b.opId)?.base).toBe(6);
    expect(q.pending).toBe(0);
    expect(q.currentRevision).toBe(7);
  });

  it("stops on conflict and rebases remaining intents with fresh ids", async () => {
    const storage = memoryStorage();
    const q = new WorkoutQueue("s1", 2, async () => ({ kind: "conflict" }), storage, uuid);
    const a = q.enqueue({ type: "set", item_id: "i1", ordinal: 1, weight_kg: 40 });
    const b = q.enqueue({ type: "set", item_id: "i1", ordinal: 2, weight_kg: 40 });
    const r = await q.flush();
    expect(r.stoppedBy?.kind).toBe("conflict");
    expect(q.pending).toBe(2);
    q.rebase(9, (op) => op.opId !== a.opId);
    const ops = q.snapshot();
    expect(ops).toHaveLength(1);
    expect(ops[0].opId).not.toBe(b.opId);
    expect(ops[0].baseRevision).toBeNull();
    expect(q.currentRevision).toBe(9);
  });
});
