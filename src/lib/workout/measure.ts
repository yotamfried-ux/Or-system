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
