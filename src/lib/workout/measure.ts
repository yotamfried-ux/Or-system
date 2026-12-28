/** How a set is measured: in repetitions, in a range of repetitions, or in seconds. A copy that an earlier version of the
 *  screen kept on the device has only repetitions, so what is missing counts as empty. */
type Planned = { prescribedReps: number | null; prescribedRepsMax?: number | null; prescribedSeconds?: number | null };
type Done = { reps: number | null; seconds?: number | null };

export const timed = (s: Planned) => s.prescribedSeconds != null;
/** "8", "8–12" or "30", without the unit. */
export const target = (s: Planned) => timed(s) ? String(s.prescribedSeconds) : s.prescribedRepsMax != null ? `${s.prescribedReps}–${s.prescribedRepsMax}` : String(s.prescribedReps ?? "—");
export const unit = (s: Planned) => timed(s) ? "שניות" : "חזרות";
export const amount = (s: Done) => s.seconds ?? s.reps;
export const doneText = (s: Done) => s.seconds != null ? `${s.seconds} שניות` : s.reps != null ? `${s.reps} חזרות` : null;

/** "3 סטים של 8 חזרות · 40 ק״ג", or each set when they differ. */
export function summarize(sets: { weightKg: number | null; reps: number | null; seconds?: number | null }[]) {
  const s = sets.filter((x) => amount(x) !== null);
  if (!s.length) return "—";
  const w = s[0].weightKg; const r = doneText(s[0]);
  const same = s.every((x) => x.weightKg === w && doneText(x) === r);
  if (same) return `${s.length} סטים של ${r}${w !== null ? ` · ${w} ק״ג` : ""}`;
  return s.map((x) => `${doneText(x)}${x.weightKg !== null ? ` ב-${x.weightKg} ק״ג` : ""}`).join(" · ");
}

/** What Or wrote for the whole exercise: the same words on every one of several sets are said once. */
export const sharedNote = (sets: { notes: string | null }[]): string | null =>
  sets.length > 1 && sets[0].notes && sets.every((s) => s.notes === sets[0].notes) ? sets[0].notes : null;
