"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";

// One small request keeps every open screen up to date, with new messages and with workouts that wait for the coach: each few seconds in a conversation or the inbox, less often
// elsewhere, and not at all while the page is hidden.
type State = { latest: string | null; unread: number; moves?: MoveRequest[]; /** Sent by this coach and not used yet. */ invites?: number };
/** A trainee moved her workout with the coach, and it waits for an answer. */
export type MoveRequest = { id: string; rel: string; name: string; revision: number; was: string; at: string };
const NONE: MoveRequest[] = [];
const NEAR = 5000, FAR = 30000;
let state: State | null = null, timer = 0, users = 0, asked = 0;
const listeners = new Set<() => void>();

function set(next: State) {
  const same = JSON.stringify(state?.moves ?? NONE) === JSON.stringify(next.moves ?? NONE);
  if (state?.latest === next.latest && state.unread === next.unread && state.invites === next.invites && same) return;
  state = same && state ? { ...next, moves: state.moves } : next;
  for (const l of listeners) l();
}
async function ask(init?: RequestInit) {
  const turn = ++asked;
  const r = await fetch("/api/v1/messages", { cache: "no-store", signal: AbortSignal.timeout(8000), ...init }).catch(() => null);
  // An answer that a later request overtook would bring back an old count.
  if (r?.ok && turn === asked) set(await r.json() as State);
}
function plan() {
  clearTimeout(timer);
  if (!users || document.hidden) return;
  timer = window.setTimeout(async () => { await ask(); plan(); }, location.pathname.includes("/messages") ? NEAR : FAR);
}
const wake = () => { if (!document.hidden) void ask(); plan(); };
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (users++ === 0) { document.addEventListener("visibilitychange", wake); wake(); }
  return () => {
    listeners.delete(listener);
    if (--users === 0) { document.removeEventListener("visibilitychange", wake); clearTimeout(timer); state = null; }
  };
}

export const useMoveRequests = () => useSyncExternalStore(subscribe, () => state?.moves ?? NONE, () => NONE);
/** After an answer, or a change in the calendar, that the next round would only show later. */
export const askNow = () => { if (users) void ask(); };
export const useInvites = () => useSyncExternalStore(subscribe, () => state?.invites ?? 0, () => 0);
export const useUnread = () => useSyncExternalStore(subscribe, () => state?.unread ?? 0, () => 0);

/** Renders the page again once a message newer than the ones it shows has arrived. */
export function useLiveMessages(shown: string | undefined, paused = false) {
  const router = useRouter();
  const latest = useSyncExternalStore(subscribe, () => state?.latest ?? null, () => null);
  const seen = useRef(shown);
  useEffect(() => { plan(); }, []);
  useEffect(() => {
    if (paused || !latest || latest === seen.current) return;
    seen.current = latest;
    if (latest !== shown) router.refresh();
  }, [latest, shown, paused, router]);
}

export const markRead = (relationshipId: string) =>
  ask({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ relationshipId }) });
