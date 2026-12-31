"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";

// One small request keeps every open screen up to date with what the other side saved: every two seconds while the screen
// is in use, less often when nobody touched it for a while, and not at all while the page is hidden.
type State = { latest: string | null; unread: number; /** Changes whenever the other side saved something. */ mark?: string; moves?: MoveRequest[]; /** Sent by this coach and not used yet. */ invites?: number };
/** A trainee moved her workout with the coach, and it waits for an answer. */
export type MoveRequest = { id: string; rel: string; name: string; revision: number; was: string; at: string };
const NONE: MoveRequest[] = [];
const pace = (idle: number) => idle < 120_000 ? 2000 : idle < 900_000 ? 5000 : 30_000;
let state: State | null = null, timer = 0, users = 0, asked = 0, touched = 0;
const listeners = new Set<() => void>();

function set(next: State) {
  const same = JSON.stringify(state?.moves ?? NONE) === JSON.stringify(next.moves ?? NONE);
  if (state?.latest === next.latest && state.unread === next.unread && state.invites === next.invites && state.mark === next.mark && same) return;
  state = same && state ? { ...next, moves: state.moves } : next;
  for (const l of listeners) l();
}
async function ask(init?: RequestInit) {
  const turn = ++asked;
  const r = await fetch("/api/v1/messages", { cache: "no-store", signal: AbortSignal.timeout(8000), ...init }).catch(() => null);
  // Read to its end also when it is not needed: an answer that is left unread keeps its connection until the time runs out.
  const next = r?.ok ? await r.json().catch(() => null) as State | null : null;
  // An answer that a later request overtook would bring back an old count.
  if (next && turn === asked) set(next);
  return !!next;
}
function plan() {
  clearTimeout(timer);
  if (!users || document.hidden) return;
  timer = window.setTimeout(async () => { await ask(); plan(); }, pace(Date.now() - touched));
}
const wake = () => { if (document.hidden) return clearTimeout(timer); touched = Date.now(); void ask(); plan(); };
/** Whoever comes back to a screen that was left alone sees at once what changed. */
const touch = () => { if (Date.now() - touched > 120_000) wake(); else touched = Date.now(); };
const signs = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (users++ === 0) { document.addEventListener("visibilitychange", wake); for (const s of signs) document.addEventListener(s, touch, { passive: true }); wake(); }
  return () => {
    listeners.delete(listener);
    if (--users === 0) { document.removeEventListener("visibilitychange", wake); for (const s of signs) document.removeEventListener(s, touch); clearTimeout(timer); state = null; }
  };
}

export const useMoveRequests = () => useSyncExternalStore(subscribe, () => state?.moves ?? NONE, () => NONE);
/** After an answer, or a change in the calendar, that the next round would only show later. */
export const askNow = async () => users > 0 && ask();
export const useMark = () => useSyncExternalStore(subscribe, () => state?.mark, () => undefined);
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
