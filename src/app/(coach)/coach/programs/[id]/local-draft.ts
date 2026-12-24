import type { Workout } from "@/lib/programs/model";

export type LocalDraft = { version: number; name: string; workouts: Workout[] };
const at = (key: string) => "or:program:" + key;

// Storage may be full or refused (private browsing). Editing goes on without the copy.
export function readDraft(key: string, version: number): LocalDraft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(at(key)) ?? "null") as LocalDraft | null;
    // A copy of an older version would undo what was published since.
    return draft?.version === version && Array.isArray(draft.workouts) && draft.workouts.length ? draft : null;
  } catch { return null; }
}
export function writeDraft(key: string, draft: LocalDraft) { try { localStorage.setItem(at(key), JSON.stringify(draft)); } catch { /* see above */ } }
export function clearDraft(key: string) { try { localStorage.removeItem(at(key)); } catch { /* see above */ } }
