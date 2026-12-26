import type { CollectionNotice } from "@/server/collection";
import type { LoadedWorkout } from "@/lib/workout/load";

// What a trainee's screens keep on this device, always under the account it belongs to: the running workout, so that it
// opens again without a connection, the draft of a check-in, and a round of measuring that is not over. Sign-out removes all of it, and so does another
// trainee who signs in here (src/components/device). Sets that were not sent yet live in src/lib/workout/queue.ts.
export const OPEN_WORKOUT = "or.workout.open";
const DRAFTS = "or.checkin.", MEASURING = "or.measuring.";

export type KeptWorkout = { account: string; until: number; workout: LoadedWorkout; healthNotice: CollectionNotice | null };
export type CheckinDraft = { v: Record<string, string>; pain: boolean };

// Storage may be full or refused (private browsing). The screens go on without the copy.
const read = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* see above */ } };
const remove = (key: string) => { try { localStorage.removeItem(key); } catch { /* see above */ } };

export const keepWorkout = (kept: KeptWorkout) => write(OPEN_WORKOUT, kept);
export const forgetWorkout = () => remove(OPEN_WORKOUT);
/** The running workout, as long as the sign-in it was opened with would still be valid. */
export function keptWorkout(now = Date.now()): KeptWorkout | null {
  const kept = read(OPEN_WORKOUT) as KeptWorkout | null;
  if (kept?.workout?.state === "active" && Array.isArray(kept.workout.items) && kept.until > now) return kept;
  if (kept) forgetWorkout();
  return null;
}

const draftKey = (account: string, checkin: string) => `${DRAFTS}${account}.${checkin}`;
export function readDraft(account: string, checkin: string): CheckinDraft | null {
  const draft = read(draftKey(account, checkin)) as CheckinDraft | null;
  return draft && typeof draft.v === "object" && draft.v && Object.values(draft.v).every((x) => typeof x === "string") ? { v: draft.v, pain: draft.pain === true } : null;
}
export const writeDraft = (account: string, checkin: string, draft: CheckinDraft) => write(draftKey(account, checkin), draft);
export const clearDraft = (account: string, checkin: string) => remove(draftKey(account, checkin));

/** Today's round of measuring: what was skipped, and a number that was typed and is not saved yet. What was saved is never here. */
export type MeasuringDraft = { date: string; skipped: string[]; typed: { key: string; text: string } | null };
const none: MeasuringDraft = { date: "", skipped: [], typed: null };
export function readMeasuring(account: string, date: string): MeasuringDraft {
  const d = read(MEASURING + account + ".") as MeasuringDraft | null;
  if (d?.date !== date || !Array.isArray(d.skipped)) return { ...none, date };
  return { date, skipped: d.skipped.filter((k) => typeof k === "string"), typed: typeof d.typed?.key === "string" && typeof d.typed.text === "string" ? { key: d.typed.key, text: d.typed.text } : null };
}
export const writeMeasuring = (account: string, d: MeasuringDraft) => d.skipped.length || d.typed ? write(MEASURING + account + ".", d) : remove(MEASURING + account + ".");

/** Removes what belongs to anyone but `account`; with null, everything. */
export function clearDevice(account: string | null) {
  try {
    for (const key of Object.keys(localStorage))
      for (const kind of [DRAFTS, MEASURING]) if (key.startsWith(kind) && !(account && key.startsWith(kind + account + "."))) localStorage.removeItem(key);
    if (!account || (read(OPEN_WORKOUT) as KeptWorkout | null)?.account !== account) localStorage.removeItem(OPEN_WORKOUT);
  } catch { /* Nothing was kept without storage. */ }
}

/** Asks the service worker to hold the current version of the offline screen (public/workout-sw.js). No personal data. */
export function keepOfflineScreen() {
  if (!("serviceWorker" in navigator)) return;
  const files = performance.getEntriesByType("resource").map((r) => new URL(r.name)).filter((u) => u.origin === location.origin).map((u) => u.pathname);
  navigator.serviceWorker.register("/workout-sw.js", { scope: "/app" }).then(() => navigator.serviceWorker.ready)
    .then((r) => r.active?.postMessage({ keep: files })).catch(() => { /* The workout goes on; only opening it again offline is missing. */ });
}
