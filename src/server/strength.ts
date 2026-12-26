import "server-only";
import { asUser } from "./trainee";
import type { Known } from "@/lib/measurements";
import type { StrengthMonth } from "@/lib/progress";

/** The heaviest weight per exercise and month, from the sets that were saved (or_private.strength_months). */
export const strengthMonths = (id: string) => asUser(async (db) => (await db.query<StrengthMonth>(`
  select exercise_id, name, month::text, heaviest::float8, workouts, last_on::text, last_weight::float8 from or_private.strength_months($1)`, [id])).rows, { readOnly: true });

/** One exercise over time: the heaviest weight of each day on which it was done. */
export const strengthDays = (id: string, exercise: string) => asUser(async (db) => (await db.query<Known>(`
  select day::text as date, weight::float8 as value from or_private.strength_days($1,$2)`, [id, exercise])).rows, { readOnly: true });

/** Whether any workout was finished until now. */
export const everTrained = (id: string) => asUser(async (db) => (await db.query<{ yes: boolean }>(
  "select exists(select 1 from public.workout_sessions where relationship_id=$1 and state in ('completed','partial')) as yes", [id])).rows[0].yes, { readOnly: true });
