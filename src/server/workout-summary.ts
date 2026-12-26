import "server-only";
import { asUser } from "./trainee";
import { readNext, readWeek } from "./program";
import { formatDate, formatTime, localDate, weekRange } from "@/lib/dates";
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
export async function workoutSummary(calendarWorkoutId: string): Promise<WorkoutSummary | null> {
  const found = await asUser(async (db) => {
    const s = (await db.query<{ id: string; rel: string; state: string; started_at: Date; finished_at: Date; scheduled_at: Date; pain: boolean }>(`
      select s.id, s.relationship_id as rel, s.state, s.started_at, s.finished_at, c.scheduled_at,
        exists(select from public.pain_reports p where p.calendar_workout_id=c.id) as pain
      from public.workout_sessions s join public.calendar_workouts c on c.id=s.calendar_workout_id
      where c.id=$1 and s.state in ('completed','partial') and s.finished_at is not null`, [calendarWorkoutId])).rows[0];
    if (!s) return null;
    const [mine, past] = await Promise.all([
      db.query<{ id: string; name: string; sets: DoneSet[] }>(`
        select i.exercise_id as id, (array_agg(i.display_name order by i.group_order, i.exercise_order))[1] as name,
          jsonb_agg(jsonb_build_object('weightKg',w.weight_kg,'reps',w.reps,'seconds',w.seconds)) as sets
        from public.workout_items i join public.workout_sets w on w.session_id=i.session_id and w.item_id=i.id and w.completed
        where i.session_id=$1 group by i.exercise_id order by min(i.group_order*100+i.exercise_order)`, [s.id]),
      db.query<{ id: string } & Before>(`
        select id, max(weight_kg)::float8 as weight, max(reps) as reps, max(seconds) as seconds,
          jsonb_agg(jsonb_build_object('weightKg',weight_kg,'reps',reps,'seconds',seconds)) filter (where turn=1) as last
        from (select i.exercise_id as id, w.weight_kg, w.reps, w.seconds, dense_rank() over (partition by i.exercise_id order by p.finished_at desc, p.id desc) as turn
          from public.workout_sessions p join public.workout_items i on i.session_id=p.id
          join public.workout_sets w on w.session_id=p.id and w.item_id=i.id and w.completed
          where p.relationship_id=$2 and p.finished_at<$3 and i.exercise_id in (select exercise_id from public.workout_items where session_id=$1)) x
        group by id`, [s.id, s.rel, s.started_at]),
    ]);
    return { s, mine: mine.rows, past: new Map(past.rows.map((r) => [r.id, r])) };
  }, { readOnly: true });
  if (!found) return null;
  const { s, mine, past } = found, all = mine.flatMap((e) => e.sets), start = weekRange().start;
  const minutes = Math.round((+s.finished_at - +s.started_at) / 60000);
  const inWeek = weekRange(s.scheduled_at).start === start;
  const [week, ahead] = inWeek ? await Promise.all([readWeek(s.rel, start), readNext(s.rel, 1)]) : [null, []];
  const now = week?.progress, one = s.state === "completed" ? "done" : "partial", after = ahead[0];
  return {
    week: now ? { now, before: { ...now, [one]: Math.max(0, now[one] - 1) } } : null,
    sets: all.length, reps: all.reduce((n, x) => n + (x.reps ?? 0), 0), minutes: minutes >= 1 && minutes <= MOST_MINUTES ? minutes : null,
    exercises: mine.flatMap((e) => { const c = compare(e.sets, past.get(e.id) ?? null); return c ? [{ id: e.id, name: e.name, ...c }] : []; }),
    next: after ? `${after.label}, ${localDate(after.scheduled_at) === localDate(new Date()) ? "היום" : formatDate(after.scheduled_at, { weekday: "long", day: "numeric", month: "numeric" })}${after.has_time ? ` בשעה ${formatTime(after.scheduled_at)}` : ""}` : null,
    pain: s.pain,
  };
}
