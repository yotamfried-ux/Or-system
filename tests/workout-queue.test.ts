import { describe, expect, it, vi, afterEach } from "vitest";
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
    expect(ops[0].baseRevision).toBe(9);
    expect(q.currentRevision).toBe(9);
  });
});

describe("WorkoutQueue delivery boundaries", () => {
  const change = { type: "set", item_id: "i1", ordinal: 1, weight_kg: 0 } as const;
  const receipt = (op: QueuedOp) => ({
    operation_id: op.opId, session_id: op.sessionId, revision: op.baseRevision! + 1, state: "active",
  });

  it("shares the actual result with overlapping callers and drains later edits", async () => {
    let unblock!: () => void;
    const wait = new Promise<void>(resolve => { unblock = resolve; });
    const q = new WorkoutQueue("s1", 4, async op => {
      await wait;
      return { kind: "accepted", receipt: receipt(op) };
    }, memoryStorage(), uuid);
    q.enqueue(change);
    const first = q.flush();
    q.enqueue({ ...change, weight_kg: null });
    const second = q.flush();
    expect(() => q.rebase(8, () => false)).toThrow();
    unblock();
    const [a,b] = await Promise.all([first, second]);
    expect(a.accepted.map(x => x.revision)).toEqual([5,6]);
    expect(b).toEqual(a);
    expect(q.pending).toBe(0);
  });

  it("keeps a stable operation after server commit when local acknowledgement fails", async () => {
    const storage = memoryStorage();
    const sent: string[] = [];
    const q = new WorkoutQueue("s1", 2, async op => {
      sent.push(op.opId);
      if (sent.length === 1) storage.failNext = true;
      return { kind: "accepted", receipt: receipt(op) };
    }, storage, uuid);
    q.enqueue(change);
    await expect(q.flush()).rejects.toThrow("quota");
    expect(q.pending).toBe(1);
    expect(q.currentRevision).toBe(2);
    expect(q.snapshot()).toEqual(storage.load("s1"));
    await q.flush();
    expect(sent).toEqual([sent[0],sent[0]]);
    expect(q.pending).toBe(0);
  });

  it("does not replace the durable queue or revision on storage errors", async () => {
    const storage = memoryStorage();
    const q = new WorkoutQueue("s1", 2, async () => ({kind:"offline"}), storage, uuid);
    const {opId} = q.enqueue(change);
    for (const act of [() => q.rebase(8, () => true), () => q.discard(opId), () => q.flush()]) {
      storage.failNext = true;
      await expect(Promise.resolve().then(act)).rejects.toThrow("quota");
      expect(q.snapshot()).toEqual(storage.load("s1"));
      expect(q.currentRevision).toBe(2);
    }
  });

  it("does not adopt an unseen remote edit when replaying a lost receipt after reload", async () => {
    const storage = memoryStorage();
    const q = new WorkoutQueue("s1", 2, async () => ({kind:"offline"}), storage, uuid);
    q.enqueue(change);
    q.enqueue({...change,weight_kg:42});
    await q.flush();
    const bases: (number|null)[] = [];
    const restored = new WorkoutQueue("s1", 7, async op => {
      bases.push(op.baseRevision);
      return bases.length === 1 ? {kind:"accepted",receipt:receipt(op)} : {kind:"conflict"};
    }, storage, uuid);
    expect((await restored.flush()).stoppedBy?.kind).toBe("conflict");
    expect(bases).toEqual([2,3]);
    expect(storage.load("s1")[0].baseRevision).toBe(3);
  });

  it.each([{session_id:"other"}, {operation_id:"other"}, {revision:12}, {state:"partial"}])("keeps the operation for a mismatched receipt %j", async override => {
    const q = new WorkoutQueue("s1", 3, async op => ({kind:"accepted",receipt:{...receipt(op), ...override}}), memoryStorage(), uuid);
    q.enqueue(change);
    expect((await q.flush()).stoppedBy?.kind).toBe("rejected");
    expect(q.pending).toBe(1);
  });
});

describe("device storage", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("preserves unreadable data and refuses to overwrite another tab's queued edits", () => {
    let raw = "[]";
    vi.stubGlobal("localStorage", { getItem: () => raw, setItem: (_:string,next:string) => { raw=next; } });
    const create = () => new WorkoutQueue("s1", 0, async () => ({kind:"offline"}), undefined, uuid);
    const a = create(), b = create();
    const command = {type:"set",item_id:uuid(),ordinal:1,reps:8} as const;
    a.enqueue(command);
    expect(() => b.enqueue(command)).toThrow("queue_changed");
    expect(create().snapshot()[0].command).toEqual(command);
    for (const bad of ["[", "null", "[{}]", raw.replace("s1","other")]) {
      raw = bad;
      expect(create).toThrow();
      expect(raw).toBe(bad);
    }
  });

  it("keeps the seconds of a set through a reload and sends them as they were", async () => {
    const storage = memoryStorage();
    new WorkoutQueue("s1", 0, async () => ({ kind: "offline" }), storage, uuid).enqueue({ type: "set", item_id: "i1", ordinal: 1, completed: true, weight_kg: null, seconds: 45 });
    const sent: QueuedOp[] = [];
    const reloaded = new WorkoutQueue("s1", 0, async (op) => { sent.push(op); return { kind: "accepted", receipt: { operation_id: op.opId, session_id: "s1", revision: 1, state: "active" } }; }, storage, uuid);
    await reloaded.flush();
    expect(sent[0].command).toEqual({ type: "set", item_id: "i1", ordinal: 1, completed: true, weight_kg: null, seconds: 45 });
  });
});
