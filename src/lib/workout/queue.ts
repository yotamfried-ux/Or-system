// Offline-first workout command queue (R15, N05, api-contracts "Versioned writes
// and offline training"). A command is persisted locally BEFORE the UI reports a
// local save; it is transmitted in order with a stable operation id and the base
// revision fixed at first send, so retries replay idempotently. A stale command
// (PT409) is surfaced as a conflict and never silently overwritten.

export type SetCommand = { type: "set"; item_id: string; ordinal: number; completed?: boolean; weight_kg?: number | null; reps?: number | null };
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

export const localQueueStorage: QueueStorage = {
  load(sessionId) {
    try { return JSON.parse(localStorage.getItem(`or.workout.queue.${sessionId}`) ?? "[]") as QueuedOp[]; } catch { return []; }
  },
  save(sessionId, ops) {
    // Throws if storage is unavailable/full: callers must not claim a local save then.
    localStorage.setItem(`or.workout.queue.${sessionId}`, JSON.stringify(ops));
  },
};

export class WorkoutQueue {
  private ops: QueuedOp[];
  private flushing = false;
  constructor(
    private sessionId: string,
    private revision: number,
    private send: (op: QueuedOp) => Promise<SendResult>,
    private storage: QueueStorage = localQueueStorage,
    private uuid: () => string = () => crypto.randomUUID(),
  ) {
    this.ops = storage.load(sessionId);
  }

  get pending() { return this.ops.length; }
  get currentRevision() { return this.revision; }
  snapshot() { return [...this.ops]; }

  /** Persist locally. Returns the op only if it was durably stored. */
  enqueue(command: WorkoutCommand): QueuedOp {
    const op: QueuedOp = { opId: this.uuid(), sessionId: this.sessionId, command, baseRevision: null, createdAt: Date.now(), attempts: 0 };
    const next = [...this.ops, op];
    this.storage.save(this.sessionId, next);
    this.ops = next;
    return op;
  }

  /** Transmit in order. Stops at the first offline/conflict/rejection. */
  async flush(): Promise<{ accepted: Receipt[]; stoppedBy?: SendResult; failedOp?: QueuedOp }> {
    if (this.flushing) return { accepted: [] };
    this.flushing = true;
    const accepted: Receipt[] = [];
    try {
      while (this.ops.length) {
        const op = this.ops[0];
        if (op.baseRevision === null) {
          op.baseRevision = this.revision;
          this.storage.save(this.sessionId, this.ops);
        }
        op.attempts += 1;
        const result = await this.send(op);
        if (result.kind !== "accepted") {
          this.storage.save(this.sessionId, this.ops);
          return { accepted, stoppedBy: result, failedOp: op };
        }
        this.revision = Math.max(this.revision, result.receipt.revision);
        this.ops = this.ops.slice(1);
        this.storage.save(this.sessionId, this.ops);
        accepted.push(result.receipt);
      }
      return { accepted };
    } finally {
      this.flushing = false;
    }
  }

  /**
   * After a conflict the caller re-reads the canonical session. Ops whose intent
   * is already satisfied are dropped; the rest get a FRESH operation id and a new
   * base revision (their intent is unchanged and was confirmed by the user).
   */
  rebase(canonicalRevision: number, keep: (op: QueuedOp) => boolean) {
    this.revision = canonicalRevision;
    this.ops = this.ops.filter(keep).map((op) => ({ ...op, opId: this.uuid(), baseRevision: null, attempts: 0 }));
    this.storage.save(this.sessionId, this.ops);
  }

  discard(opId: string) {
    this.ops = this.ops.filter((o) => o.opId !== opId);
    this.storage.save(this.sessionId, this.ops);
  }
}
