import "server-only";
import type { PoolClient } from "pg";
import { asUser } from "./trainee";
import { addDaysIso, localDate, localMidnightUtc } from "@/lib/dates";
import { weekProgress, type FreezeDays, type WeekProgress } from "@/lib/week-progress";
import type { StoredWorkout } from "@/lib/programs/model";
import type { DoneSet } from "@/lib/workout/compare";

/** A workout on a trainee's calendar. `open`: with Or, without a program. `current`: from the program that is in use now. */
export type Booked = { id: string; scheduled_at: Date; state: string; revision: number; key: string | null; label: string; grouped: boolean; kind: "coach" | "self"; has_time: boolean; open: boolean; missed: boolean; current: boolean; move: "waiting" | "declined" | null; asked: Date | null };

/** The name comes from the version that the assignment holds, also after that assignment ended. `where` is written here, never by a caller outside this file. */
async function booked(db: PoolClient, where: string, order: "asc" | "desc", values: unknown[], limit: number, offset = 0) {
  return (await db.query<Booked>(`
    with visible as materialized (select * from public.calendar_workouts where relationship_id=$1 and ${where}
      order by scheduled_at ${order}, id ${order} limit ${limit} offset ${offset})
    select c.id, c.scheduled_at, c.state, c.revision::int, c.kind, c.has_time, c.workout_key as key, c.assignment_id is null as open, c.missed_at is not null as missed, c.move_from as asked,
      a.id is not null and a.ended_at is null as current,
      case when c.state='planned' and c.scheduled_at>now() then c.move_state end as move,
      coalesce((select w->>'name' from jsonb_array_elements(v.workouts) w where w->>'key'=c.workout_key limit 1),'אימון '||c.workout_key,'אימון עם אור') as label,
      exists(select from public.group_session_participants g where g.calendar_workout_id=c.id and g.removed_at is null) as grouped
    from visible c left join public.program_assignments a on a.id=c.assignment_id
    left join public.program_versions v on v.program_id=a.program_id and v.version=a.program_version
    order by c.scheduled_at ${order}, c.id ${order}`, values)).rows;
}

const read = <T>(fn: (db: PoolClient) => Promise<T>) => asUser(fn, { readOnly: true });
const freezesBetween = async (db: PoolClient, id: string, from: string, before: string) => (await db.query<FreezeDays>(`
  select f.starts_on::text, f.ends_on::text from public.membership_freezes f join public.memberships m on m.id=f.membership_id
  where m.relationship_id=$1 and f.cancelled_at is null and f.starts_on<$3::date and f.ends_on>$2::date order by f.starts_on`, [id, from, before])).rows;

export type Week = { start: string; workouts: Booked[]; freezes: FreezeDays[]; progress: WeekProgress };
/** One week from its Sunday: the workouts, the freezes, and what counts. */
export const readWeek = (id: string, start: string): Promise<Week> => read(async (db) => {
  const before = addDaysIso(start, 7);
  const [workouts, freezes] = await Promise.all([
    booked(db, "scheduled_at>=$2 and scheduled_at<$3", "asc", [id, localMidnightUtc(start), localMidnightUtc(before)], 200),
    freezesBetween(db, id, start, before),
  ]);
  return { start, workouts, freezes, progress: weekProgress(workouts, freezes, start, localDate(new Date())) };
});

/** The last `count` weeks up to the one that begins on `start`, oldest first, for a row of suns. */
export const readWeeks = (id: string, start: string, count: number): Promise<{ start: string; progress: WeekProgress }[]> => read(async (db) => {
  const first = addDaysIso(start, -7 * (count - 1)), before = addDaysIso(start, 7), today = localDate(new Date());
  const [{ rows }, freezes] = await Promise.all([
    db.query<{ scheduled_at: Date; state: string; open: boolean; missed: boolean }>(`select scheduled_at, state, assignment_id is null as open, missed_at is not null as missed
      from public.calendar_workouts where relationship_id=$1 and scheduled_at>=$2 and scheduled_at<$3 and state<>'cancelled'`, [id, localMidnightUtc(first), localMidnightUtc(before)]),
    freezesBetween(db, id, first, before),
  ]);
  return Array.from({ length: count }, (_, i) => addDaysIso(first, 7 * i)).map((day) => ({ start: day, progress: weekProgress(rows, freezes, day, today) }));
});

/** For the home page: a workout that is still running from an earlier day, and then what is ahead. */
export const readNext = (id: string, limit: number) => read(async (db) => {
  const today = localMidnightUtc(localDate(new Date()));
  const [running, ahead] = await Promise.all([
    booked(db, "state='in_progress' and scheduled_at<$2", "desc", [id, today], 1),
    booked(db, "state in ('planned','in_progress') and missed_at is null and scheduled_at>=$2", "asc", [id, today], limit),
  ]);
  return [...running, ...ahead].slice(0, limit);
});

/** How much was done until now, and when the last time was. */
export const readDone = (id: string) => read(async (db) => (await db.query<{ total: number; last: Date | null }>(
  "select count(*)::int as total, max(finished_at) as last from public.workout_sessions where relationship_id=$1 and state in ('completed','partial')", [id])).rows[0]);

const SIZE = 25;
export type Listed = { rows: Booked[]; more: boolean };
/** What is booked from `from` on. */
export const readLater = (id: string, from: string, page: number): Promise<Listed> => read(async (db) => {
  const rows = await booked(db, "scheduled_at>=$2 and state not in ('completed','partial')", "asc", [id, localMidnightUtc(from)], SIZE + 1, (page - 1) * SIZE);
  return { rows: rows.slice(0, SIZE), more: rows.length > SIZE };
});
/** What is behind. A workout that was completed belongs here also when it was done before its time. */
export const readHistory = (id: string, page: number): Promise<Listed> => read(async (db) => {
  const rows = await booked(db, "(scheduled_at<$2 or state in ('completed','partial'))", "desc", [id, localMidnightUtc(localDate(new Date()))], SIZE + 1, (page - 1) * SIZE);
  return { rows: rows.slice(0, SIZE), more: rows.length > SIZE };
});

export type InUse = { workouts: StoredWorkout[]; next: string | null; english: Map<string, string>; previous: Map<string, DoneSet[]> };
/** The program in use, and what was written down for each exercise the last time it was done. */
export const readProgram = (id: string): Promise<InUse | null> => read(async (db) => {
  const found = (await db.query<{ workouts: StoredWorkout[]; next: string | null }>(`
    select v.workouts, (select c.workout_key from public.calendar_workouts c where c.relationship_id=$1 and c.assignment_id=a.id and c.state in ('planned','in_progress')
      and c.scheduled_at>=$2 order by c.scheduled_at, c.id limit 1) as next
    from public.program_assignments a join public.program_versions v on v.program_id=a.program_id and v.version=a.program_version
    where a.relationship_id=$1 and a.ended_at is null order by a.assigned_at desc, a.id limit 1`, [id, localMidnightUtc(localDate(new Date()))])).rows[0];
  if (!found) return null;
  const exercises = [...new Set(found.workouts.flatMap((w) => w.groups.flatMap((g) => g.exercises.map((e) => e.exercise_id))))];
  const [names, sets] = await Promise.all([
    db.query<{ id: string; name_en: string | null }>("select id, name_en from public.exercises where id=any($1::uuid[])", [exercises]),
    // The same choice of the last time as inside a workout (or_private.previous_exercise_sets_v2).
    db.query<{ exercise_id: string; weight_kg: string | null; reps: number | null; seconds: number | null }>(`
      with last as (
        select distinct on (i.exercise_id) i.exercise_id, s.id from public.workout_sessions s join public.workout_items i on i.session_id=s.id
        where s.relationship_id=$1 and s.finished_at is not null and i.exercise_id=any($2::uuid[])
          and exists(select from public.workout_sets p where p.session_id=s.id and p.item_id=i.id and p.completed)
        order by i.exercise_id, s.finished_at desc, s.id desc)
      select l.exercise_id, p.weight_kg, p.reps, p.seconds from last l join public.workout_items i on i.session_id=l.id and i.exercise_id=l.exercise_id
      join public.workout_sets p on p.session_id=i.session_id and p.item_id=i.id and p.completed
      order by i.group_order, i.exercise_order, p.ordinal`, [id, exercises]),
  ]);
  const previous = new Map<string, DoneSet[]>();
  for (const s of sets.rows) previous.set(s.exercise_id, [...(previous.get(s.exercise_id) ?? []), { weightKg: s.weight_kg === null ? null : Number(s.weight_kg), reps: s.reps, seconds: s.seconds }]);
  return { ...found, english: new Map(names.rows.map((e) => [e.id, e.name_en ?? ""])), previous };
});
