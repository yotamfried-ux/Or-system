"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { WorkoutQueue, type QueuedOp, type SendResult, type WorkoutCommand } from "@/lib/workout/queue";
import type { LoadedWorkout, WorkoutItem } from "@/lib/workout/load";
import { canonical, sync as sendOperation } from "./actions";
import { forgetWorkout, keepOfflineScreen, keepWorkout, OPEN_WORKOUT, type KeptWorkout } from "@/lib/device";

export type SyncState = "loading" | "saved" | "pending" | "offline" | "error" | "conflict";
type Problem = "storage" | "unreadable" | "delivery" | "rejected";

async function send(op: QueuedOp): Promise<SendResult> {
  if (!navigator.onLine) return {kind:"offline"};
  try {
    const {data,error} = await sendOperation(op);
    if (!error) return {kind:"accepted", receipt:data as Extract<SendResult,{kind:"accepted"}>["receipt"]};
    if (error.code === "PT409" && error.message === "workout_revision_conflict") return {kind:"conflict"};
    if (!error.code || error.message?.includes("Failed to fetch")) return {kind:"offline"};
    return {kind:"rejected",code:error.code};
  } catch {
    return {kind:"offline"};
  }
}

// Opened from the device without a connection: sets are kept, and the real page sends them once it opens.
const offlineSend = async (): Promise<SendResult> => ({kind:"offline"});

// Reapply every patch in order, including explicit nulls and zeroes. A
// structural edit needs the server's actual prescription and coaching cues.
function project(items: WorkoutItem[], command: WorkoutCommand) {
  if (command.type !== "set") return items;
  return items.map(it => it.id !== command.item_id ? it : {
    ...it, sets: it.sets.map(s => s.ordinal !== command.ordinal ? s : {
      ...s,
      ...(command.completed === undefined ? {} : {completed:command.completed}),
      ...(command.reps === undefined ? {} : {reps:command.reps}),
      ...(command.seconds === undefined ? {} : {seconds:command.seconds}),
      ...(command.weight_kg === undefined ? {} : {weightKg:command.weight_kg,weightEntered:true}),
    }),
  });
}

/** `device` says whose workout it is, for opening it again without a connection. Without it the workout is offline already. */
export function useWorkoutSync(snapshot: LoadedWorkout, device: Omit<KeptWorkout,"workout"> | null) {
  // The screen is keyed by session. A background route refresh must never
  // replace the in-flight queue or adopt a revision the user has not seen.
  const [initial] = useState(snapshot);
  const [items,setItems] = useState(initial.items);
  const [state,setState] = useState(initial.state);
  const [sync,setSync] = useState<SyncState>("loading");
  const [pending,setPending] = useState(0);
  const [problem,setProblem] = useState<Problem | null>(null);
  const [conflict,setConflict] = useState<LoadedWorkout | null>(null);
  const [structural,setStructural] = useState(false);
  const [generation,setGeneration] = useState(0);
  const queue = useRef<WorkoutQueue | null>(null);
  const failed = useRef<WorkoutCommand | null>(null);
  const syncing = useRef<WorkoutQueue | null>(null);
  const blocked = useRef(false);
  const refreshItems = useRef(false);
  const detached = !device;

  function fail(kind: Problem) {
    blocked.current = true;
    setSync("error");
    setProblem(kind);
  }

  const flush = useCallback(async () => {
    const q = queue.current;
    if (!q || !q.pending || syncing.current || blocked.current) return;
    syncing.current = q;
    try {
      const r = await q.flush();
      if (queue.current !== q) return;
      setPending(q.pending);
      if (failed.current) return;
      if (r.stoppedBy?.kind === "offline") {
        setSync("offline");
      } else if (r.stoppedBy?.kind === "conflict") {
        blocked.current = true;
        setSync("conflict");
        const server = await canonical(initial.calendarWorkoutId);
        if (queue.current !== q) return;
        if (!server || server.sessionId !== initial.sessionId) return fail("delivery");
        setConflict(server);
      } else if (r.stoppedBy) {
        fail(r.stoppedBy.kind === "rejected" && ["PT404","PT409","PT422"].includes(r.stoppedBy.code) ? "rejected" : "delivery");
      } else if (!q.pending) {
        if (refreshItems.current || q.currentRevision < initial.revision) {
          window.location.reload();
          return;
        }
        setState(r.accepted.at(-1)?.state as LoadedWorkout["state"] ?? initial.state);
        setStructural(false);
        setSync("saved");
      }
    } catch {
      if (queue.current === q && !failed.current) fail("delivery");
    } finally {
      if (syncing.current === q) syncing.current = null;
    }
  }, [initial]);

  useEffect(() => {
    let q: WorkoutQueue;
    try { q = new WorkoutQueue(initial.sessionId,initial.revision,detached ? offlineSend : send); }
    catch { fail("unreadable"); return; }
    queue.current = q;
    blocked.current = false;
    setPending(q.pending);
    const ops = q.snapshot();
    setItems(ops.reduce((prev,op) => project(prev,op.command),initial.items));
    refreshItems.current = ops.some(op => op.command.type === "swap" || op.command.type === "bonus");
    setStructural(ops.some(op => op.command.type !== "set"));
    setSync(q.pending ? (navigator.onLine ? "pending" : "offline") : "saved");
    if (q.pending) void flush();
    const online = () => void flush();
    const offline = () => { if (!blocked.current && q.pending) setSync("offline"); };
    window.addEventListener("online",online);
    window.addEventListener("offline",offline);
    return () => {
      window.removeEventListener("online",online);
      window.removeEventListener("offline",offline);
      queue.current = null;
      syncing.current = null;
    };
  }, [initial,flush,detached]);

  const [signedOut,setSignedOut] = useState(false);
  useEffect(() => {
    if (detached) return;
    keepOfflineScreen();
    const removed = (e: StorageEvent) => { if (e.key === OPEN_WORKOUT && e.newValue === null) setSignedOut(true); };
    window.addEventListener("storage",removed);
    return () => window.removeEventListener("storage",removed);
  }, [detached]);
  // The copy holds what the screen shows, and the revision its unsent sets start from. Applying those again changes nothing.
  const {account,until,healthNotice} = device ?? {};
  useEffect(() => {
    if (!account || !until || signedOut || sync === "loading") return;
    if (state !== "active") return forgetWorkout();
    keepWorkout({account,until,healthNotice:healthNotice ?? null,workout:{...initial,
      revision:queue.current?.currentRevision ?? initial.revision,items:items.map(it => ({...it,demo:null,notes:undefined}))}});
  }, [account,until,healthNotice,signedOut,initial,items,state,sync,pending]);

  function enqueue(command: WorkoutCommand) {
    const q = queue.current;
    if (!q || blocked.current || q.snapshot().some(op => op.command.type !== "set")) return false;
    try { q.enqueue(command); }
    catch { failed.current = command; fail("storage"); return false; }
    failed.current = null;
    setItems(prev => project(prev,command));
    refreshItems.current = command.type === "bonus" || command.type === "swap";
    setStructural(command.type !== "set");
    setPending(q.pending);
    setSync(navigator.onLine ? "pending" : "offline");
    void flush();
    return true;
  }

  function retry() {
    if (!queue.current) { window.location.reload(); return; }
    if (conflict) { setProblem(null); setSync("conflict"); return; }
    blocked.current = false;
    setProblem(null);
    if (failed.current) enqueue(failed.current);
    else { setSync("pending"); void flush(); }
  }

  function resolve(keep: boolean) {
    const q = queue.current;
    if (!q || (keep && conflict?.state !== "active")) return;
    try { q.rebase(conflict?.revision ?? q.currentRevision, () => keep); }
    catch { fail("delivery"); return; }
    if (!keep || !conflict) { window.location.reload(); return; }
    const ops = q.snapshot();
    setItems(ops.reduce((prev,op) => project(prev,op.command),conflict.items));
    setGeneration(g => g + 1);
    setConflict(null);
    setProblem(null);
    setSync("pending");
    blocked.current = false;
    void flush();
  }

  return {
    items,state,sync,pending,problem,conflict,enqueue,retry,resolve,generation,structural,
    locked: structural || sync === "loading" || sync === "conflict" || sync === "error",
  };
}
