import * as z from "zod/mini"; // this file is sent to the browser

// Offline-first workout command queue (R15, N05, api-contracts "Versioned writes
// and offline training"). A command is persisted locally BEFORE the UI reports a
// local save; it is transmitted in order with a stable operation id and the base
// revision fixed before transmission, so retries replay idempotently. A stale command
// (PT409) is surfaced as a conflict and never silently overwritten.

export type SetCommand = { type: "set"; item_id: string; ordinal: number; completed?: boolean; weight_kg?: number | null; reps?: number | null; seconds?: number | null };
export type SwapCommand = { type: "swap"; item_id: string; exercise_id: string };
export type BonusCommand = { type: "bonus"; item_id: string; exercise_id: string };
export type FinishCommand = { type: "finish"; outcome: "partial" | "completed" };
export type WorkoutCommand = SetCommand | SwapCommand | BonusCommand | FinishCommand;

export type QueuedOp = { opId: string; sessionId: string; command: WorkoutCommand; baseRevision: number | null; createdAt: number; attempts: number };
export type Receipt = { operation_id: string; session_id: string; revision: number; state: string; item_id?: string };

export type SendResult =
  | { kind: "accepted"; receipt: Receipt }
  | { kind: "conflict" }
  | { kind: "rejected"; code: string }
  | { kind: "offline" };

export interface QueueStorage { load(sessionId: string): QueuedOp[]; save(sessionId: string, ops: QueuedOp[]): void }

const commandSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("set"), item_id: z.uuid(), ordinal: z.int().check(z.positive()),
    completed: z.optional(z.boolean()), weight_kg: z.nullish(z.number()), reps: z.nullish(z.int()), seconds: z.nullish(z.int()),
  }).check(z.refine(c => c.completed !== undefined || c.weight_kg !== undefined || c.reps !== undefined || c.seconds !== undefined)),
  ...(["swap", "bonus"] as const).map(type => z.strictObject({type:z.literal(type),item_id:z.uuid(),exercise_id:z.uuid()})),
  z.strictObject({ type:z.literal("finish"), outcome:z.enum(["partial","completed"]) }),
]);

// A tab must not replace edits it did not load. Keep the exact bytes observed
// by this instance, including previous versions' property order.
function localQueueStorage(): QueueStorage {
  let previous: string | null;
  return {
    load(sessionId) {
      previous = localStorage.getItem(`or.workout.queue.${sessionId}`);
      if (previous === null) return [];
      const ops = z.array(z.strictObject({
        opId:z.uuid(), sessionId:z.literal(sessionId), command:commandSchema,
        baseRevision:z.nullable(z.int().check(z.nonnegative())), createdAt:z.int().check(z.nonnegative()), attempts:z.int().check(z.nonnegative()),
      })).parse(JSON.parse(previous));
      if (new Set(ops.map(op => op.opId)).size !== ops.length) throw new Error("duplicate_operation");
      return ops;
    },
    save(sessionId, ops) {
      const key = `or.workout.queue.${sessionId}`;
      if (previous !== localStorage.getItem(key)) throw new Error("queue_changed");
      const next = JSON.stringify(ops);
      localStorage.setItem(key, next);
      previous = next;
    },
  };
}

type FlushResult = { accepted: Receipt[]; stoppedBy?: SendResult; failedOp?: QueuedOp };

export class WorkoutQueue {
  private ops: QueuedOp[];
  private flushing?: Promise<FlushResult>;
  constructor(
    private sessionId: string,
    private revision: number,
    private send: (op: QueuedOp) => Promise<SendResult>,
    private storage: QueueStorage = localQueueStorage(),
    private uuid: () => string = () => crypto.randomUUID(),
  ) {
    this.ops = storage.load(sessionId);
  }

  get pending() { return this.ops.length; }
  get currentRevision() { return this.revision; }
  snapshot() { return [...this.ops]; }

  private persist(ops: QueuedOp[]) {
    this.storage.save(this.sessionId, ops);
    this.ops = ops;
  }

  enqueue(command: WorkoutCommand): QueuedOp {
    const op: QueuedOp = {
      opId: this.uuid(), sessionId: this.sessionId, command,
      baseRevision: this.pending ? null : this.revision, createdAt: Date.now(), attempts: 0,
    };
    this.persist([...this.ops, op]);
    return op;
  }

  flush(): Promise<FlushResult> {
    return this.flushing ??= this.drain().finally(() => { this.flushing = undefined; });
  }

  private async drain(): Promise<FlushResult> {
    const accepted: Receipt[] = [];
    while (this.ops.length) {
      const first = this.ops[0];
      const op = { ...first, baseRevision: first.baseRevision ?? this.revision, attempts: first.attempts + 1 };
      this.persist([op, ...this.ops.slice(1)]);
      const result = await this.send(op);
      if (result.kind !== "accepted") return { accepted, stoppedBy: result, failedOp: op };
      const { receipt } = result;
      if (receipt?.operation_id !== op.opId || receipt.session_id !== this.sessionId ||
          receipt.revision !== op.baseRevision + 1 ||
          receipt.state !== (op.command.type === "finish" ? op.command.outcome : "active")) {
        return { accepted, stoppedBy: {kind:"rejected",code:"unexpected_receipt"}, failedOp: op };
      }
      // Include edits enqueued during the send. Chain to the acknowledged
      // revision even if a reload saw a newer revision from another device.
      const rest = this.ops.slice(1);
      if (rest.length) rest[0] = { ...rest[0], baseRevision: receipt.revision };
      this.persist(rest);
      this.revision = receipt.revision;
      accepted.push(receipt);
    }
    return { accepted };
  }

  /** Only after an explicit decision against a specific canonical revision. */
  rebase(canonicalRevision: number, keep: (op: QueuedOp) => boolean) {
    if (this.flushing) throw new Error("sync_in_progress");
    this.persist(this.ops.filter(keep).map((op, index) => ({
      ...op, opId: this.uuid(), baseRevision: index ? null : canonicalRevision, attempts: 0,
    })));
    this.revision = canonicalRevision;
  }

  discard(opId: string) {
    if (this.flushing) throw new Error("sync_in_progress");
    this.persist(this.ops.filter((o) => o.opId !== opId));
  }
}
