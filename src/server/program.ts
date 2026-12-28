import "server-only";
import type { PoolClient } from "pg";
import { asUser } from "./trainee";
import { myGroups } from "./groups";
import { addDaysIso, localDate, localMidnightUtc } from "@/lib/dates";
import { weekProgress, type FreezeDays, type WeekProgress } from "@/lib/week-progress";
import type { StoredWorkout } from "@/lib/programs/model";
import type { DoneSet } from "@/lib/workout/compare";

/** A workout on a trainee's calendar. `open`: with Or, without a program. `current`: from the program that is in use now. */
export type Booked = { id: string; scheduled_at: Date; state: string; revision: number; key: string | null; label: string; grouped: boolean; kind: "coach" | "self"; has_time: boolean; open: boolean; missed: boolean; current: boolean; move: "waiting" | "declined" | null; asked: Date | null };

/** The name comes from the version that the assignment holds, also after that assignment ended. `where` is written here, never by a caller outside this file.
 * What stands beside a workout is looked up one key at a time. As joins, the row policies of those tables would run for every row they hold, of all trainees. */
async function booked(db: PoolClient, where: string, order: "asc" | "desc", values: unknown[], limit: number, offset = 0) {
  return (await db.query<Booked>(`
    with visible as materialized (select * from public.calendar_workouts where relationship_id=$1 and ${where}
      order by scheduled_at ${order}, id ${order} limit ${limit} offset ${offset}),
    used as materialized (select u.id, x.ended_at, x.workouts from (select distinct assignment_id as id from visible where assignment_id is not null) u
      cross join lateral (select a.ended_at, (select v.workouts from public.program_versions v where v.program_id=a.program_id and v.version=a.program_version) as workouts
        from public.program_assignments a where a.id=u.id offset 0) x)
    select c.id, c.scheduled_at, c.state, c.revision::int, c.kind, c.has_time, c.workout_key as key, c.assignment_id is null as open, c.missed_at is not null as missed, c.move_from as asked,
      a.id is not null and a.ended_at is null as current,
      case when c.state='planned' and c.scheduled_at>now() then c.move_state end as move,
      coalesce((select w->>'name' from jsonb_array_elements(a.workouts) w where w->>'key'=c.workout_key limit 1),'אימון '||c.workout_key,'אימון פרונטלי') as label,
      coalesce((select true from public.group_session_participants g where g.calendar_workout_id=c.id and g.removed_at is null limit 1),false) as grouped
    from visible c left join used a on a.id=c.assignment_id
    order by c.scheduled_at ${order}, c.id ${order}`, values)).rows;
}

const read = <T>(fn: (db: PoolClient) => Promise<T>) => asUser(fn, { readOnly: true });
const freezesBetween = async (db: PoolClient, id: string, from: string, before: string) => (await db.query<FreezeDays>(`
  select f.starts_on::text, f.ends_on::text from public.membership_freezes f join public.memberships m on m.id=f.membership_id
  where m.relationship_id=$1 and f.cancelled_at is null and f.starts_on<$3::date and f.ends_on>$2::date order by f.starts_on`, [id, from, before])).rows;

/** Frontal is a workout with Or, online is one that is done alone. */
export type Way = "online" | "frontal";
export const wayOf = (r: Pick<Booked, "kind">): Way => r.kind === "self" ? "online" : "frontal";
/** `both`: from this week on there are workouts of both ways, so it makes sense to choose between them. */
export type Week = { start: string; both: boolean; workouts: Booked[]; freezes: FreezeDays[]; progress: WeekProgress };
/** One week from its Sunday: the workouts, the freezes, and what counts. */
export const readWeek = (id: string, start: string): Promise<Week> => read(async (db) => {
  const before = addDaysIso(start, 7);
  const [workouts, freezes, { rows: [{ both }] }] = await Promise.all([
    booked(db, "scheduled_at>=$2 and scheduled_at<$3", "asc", [id, localMidnightUtc(start), localMidnightUtc(before)], 200),
    freezesBetween(db, id, start, before),
    db.query<{ both: boolean }>("select count(distinct kind='self')=2 as both from public.calendar_workouts where relationship_id=$1 and scheduled_at>=$2 and state<>'cancelled'", [id, localMidnightUtc(start)]),
  ]);
  return { start, both, workouts, freezes, progress: weekProgress(workouts, freezes, start, localDate(new Date())) };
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

/** Asked together with the rest of a page, so it adds no round trip. */
export const readGroups = () => read(myGroups);

const SIZE = 25;
export type Listed = { rows: Booked[]; more: boolean };
/** Fixed days fill twelve weeks ahead, so a page of what is ahead is short. */
const AHEAD = 8;
/** What is booked from `from` on. */
export const readLater = (id: string, from: string, page: number, way?: Way): Promise<Listed> => read(async (db) => {
  const rows = await booked(db, `scheduled_at>=$2 and state not in ('completed','partial')${way ? ` and kind${way === "online" ? "=" : "<>"}'self'` : ""}`, "asc", [id, localMidnightUtc(from)], AHEAD + 1, (page - 1) * AHEAD);
  return { rows: rows.slice(0, AHEAD), more: rows.length > AHEAD };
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
    db.query<{ exercise_id: string; last_sets: DoneSet[] }>("select exercise_id, last_sets from or_private.exercise_history($1,$2,now())", [id, exercises]),
  ]);
  return { ...found, english: new Map(names.rows.map((e) => [e.id, e.name_en ?? ""])), previous: new Map(sets.rows.map((e) => [e.exercise_id, e.last_sets])) };
});
