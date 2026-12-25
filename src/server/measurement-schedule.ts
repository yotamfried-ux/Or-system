import "server-only";
import { asUser } from "./trainee";
import { measureLabel, rhythmText, type MeasureKind } from "@/lib/rhythm";

type Slot = { kind: MeasureKind; every: number; unit: "day" | "week" | "month"; last: string | null; dueOn: string; due: boolean; quiet: boolean };
/** What is measured and when, in the order weight, circumferences, photos. A kind without reminders is not in the list. */
export async function measurementSchedule(id: string) {
  const { rows } = await asUser((db) => db.query<{ schedule: Slot[] }>("select or_private.my_tracking($1) schedule", [id]));
  return rows[0].schedule.map((slot) => ({ ...slot, label: measureLabel[slot.kind], cadence: rhythmText(slot) }));
}
