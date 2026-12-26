import "server-only";
import { asUser } from "./trainee";
import { readNext, readWeek } from "./program";
import { formatDate, formatTime, localDate, weekRange } from "@/lib/dates";
import type { LoadedWorkout } from "@/lib/workout/load";
import type { WeekProgress } from "@/lib/week-progress";
import { compare, type Before, type Compared, type DoneSet } from "@/lib/workout/compare";

export type WorkoutSummary = {
  /** Null for a workout of another week. `before`: the same week without this workout. */
  week: { now: WeekProgress; before: WeekProgress } | null;
  /** Completed sets and their repetitions, and how long it took when that is known. */
  sets: number; reps: number; minutes: number | null;
  exercises: ({ id: string; name: string } & Compared)[];
  /** What comes after it, only with the week. */
  next: string | null;
  /** Pain was reported in this workout: the screen stays quiet. */
  pain: boolean;
};

/** Longer than this, the workout was probably left open, and the time says nothing. */
const MOST_MINUTES = 180;

/** What a finished workout amounts to, from what is saved. It compares only with what came before it, so an old workout always shows the same. */
export async function workoutSummary(w: LoadedWorkout, relationshipId: string): Promise<WorkoutSummary | null> {
  // The sets were read with the workout. An exercise that stands in it twice is one line here.
  const mine = new Map<string, { id: string; name: string; sets: DoneSet[] }>();
  for (const i of w.items) {
    const sets = i.sets.filter((x) => x.completed).map((x) => ({ weightKg: x.weightKg, reps: x.reps, seconds: x.seconds ?? null }));
    if (!sets.length) continue;
    const e = mine.get(i.exerciseId);
    if (e) e.sets.push(...sets); else mine.set(i.exerciseId, { id: i.exerciseId, name: i.name, sets });
  }
  const start = weekRange().start, inWeek = weekRange(new Date(w.scheduledAt)).start === start;
  const [s, past, week, ahead] = await Promise.all([
    asUser(async (db) => (await db.query<{ state: string; started_at: Date; finished_at: Date; pain: boolean }>(`
      select s.state, s.started_at, s.finished_at, exists(select from public.pain_reports p where p.calendar_workout_id=s.calendar_workout_id) as pain
      from public.workout_sessions s where s.id=$1 and s.state in ('completed','partial') and s.finished_at is not null`, [w.sessionId])).rows[0], { readOnly: true }),
    asUser(async (db) => (await db.query<{ id: string } & Before>(`select exercise_id as id, last_sets as last, weight_kg::float8 as weight, reps, seconds
      from or_private.exercise_history($1,$2,(select started_at from public.workout_sessions where id=$3))`, [relationshipId, [...mine.keys()], w.sessionId])).rows, { readOnly: true }),
    inWeek ? readWeek(relationshipId, start) : null,
    inWeek ? readNext(relationshipId, 1) : [],
  ]);
  if (!s) return null;
  const before = new Map(past.map((r) => [r.id, r])), all = [...mine.values()].flatMap((e) => e.sets);
  const minutes = Math.round((+s.finished_at - +s.started_at) / 60000);
  const now = week?.progress, one = s.state === "completed" ? "done" : "partial", after = ahead[0];
  return {
    week: now ? { now, before: { ...now, [one]: Math.max(0, now[one] - 1) } } : null,
    sets: all.length, reps: all.reduce((n, x) => n + (x.reps ?? 0), 0), minutes: minutes >= 1 && minutes <= MOST_MINUTES ? minutes : null,
    exercises: [...mine.values()].flatMap((e) => { const c = compare(e.sets, before.get(e.id) ?? null); return c ? [{ id: e.id, name: e.name, ...c }] : []; }),
    next: after ? `${after.label}, ${localDate(after.scheduled_at) === localDate(new Date()) ? "היום" : formatDate(after.scheduled_at, { weekday: "long", day: "numeric", month: "numeric" })}${after.has_time ? ` בשעה ${formatTime(after.scheduled_at)}` : ""}` : null,
    pain: s.pain,
  };
}
