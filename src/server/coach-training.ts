import "server-only";
import type { PoolClient } from "pg";
import { asUser } from "./trainee";
import { localDate, localMidnightUtc } from "@/lib/dates";

/** `$1` is the assignment alias, `$2` the calendar alias: the workout's name in the version it was planned from. */
export const workoutName = (assignment: string, calendar: string) => `coalesce((select w->>'name' from public.program_versions v, jsonb_array_elements(v.workouts) w
  where v.program_id=${assignment}.program_id and v.version=${assignment}.program_version and w->>'key'=${calendar}.workout_key limit 1),'אימון '||${calendar}.workout_key)`;

export type Planned = { id: string; name: string; at: string; matches: boolean };
export type Impact = {
  client: string; program: string; version: number;
  /** Active assignments of this program, which the new one ends. */
  replaces: { id: string; version: number }[];
  /** Other active programs of the same trainee. They go on. */
  others: string[]; planned: Planned[]; same: boolean;
};

/** What assigning a program to a trainee changes, read before the coach confirms. `keys` describe a version not published yet. */
export async function assignmentImpact(db: PoolClient, relationshipId: string, programId: string, version: number | null, keys: string[] | null): Promise<Impact | null> {
  const { rows: [head] } = await db.query<{ client: string; program: string; version: number; keys: string[] }>(`
    select coalesce(o.display_name,'מתאמנת') as client,p.name as program,v.version,
      array(select w->>'key' from jsonb_array_elements(v.workouts) w) as keys
    from public.coach_trainees r join public.programs p on p.coach_id=r.coach_id and p.id=$2
    join public.program_versions v on v.program_id=p.id and v.version=coalesce($3,p.latest_version)
    left join public.profiles o on o.id=r.trainee_id
    where r.id=$1 and r.coach_id=auth.uid() and r.active`, [relationshipId, programId, version]);
  if (!head) return null;
  const { rows: active } = await db.query<{ id: string; program_id: string; version: number; name: string }>(`
    select a.id,a.program_id,a.program_version as version,p.name from public.program_assignments a join public.programs p on p.id=a.program_id
    where a.relationship_id=$1 and a.ended_at is null order by a.id`, [relationshipId]);
  const replaces = active.filter((a) => a.program_id === programId).map(({ id, version: v }) => ({ id, version: v }));
  const planned = replaces.length ? await upcoming(db, relationshipId, programId) : [];
  const known = keys ?? head.keys, next = keys ? head.version + 1 : head.version;
  return {
    client: head.client, program: head.program, version: next, replaces,
    others: active.filter((a) => a.program_id !== programId).map((a) => a.name),
    planned: planned.map(({ key, ...w }) => ({ ...w, matches: known.includes(key) })),
    same: replaces.length > 0 && replaces.every((a) => a.version === next),
  };
}

/** Workouts of a program that are still ahead, from today on. */
async function upcoming(db: PoolClient, relationshipId: string, programId: string) {
  const { rows } = await db.query<{ id: string; key: string; name: string; at: Date }>(`
    select c.id,c.workout_key as key,c.scheduled_at as at,${workoutName("a", "c")} as name
    from public.program_assignments a join public.calendar_workouts c on c.assignment_id=a.id
    where a.relationship_id=$1 and a.program_id=$2 and (a.ended_at is null or a.replaced_by is not null)
      and c.state='planned' and c.scheduled_at>=$3 order by c.scheduled_at,c.id`, [relationshipId, programId, localMidnightUtc(localDate(new Date()))]);
  return rows.map((r) => ({ ...r, at: r.at.toISOString() }));
}

export async function endingImpact(db: PoolClient, assignmentId: string) {
  const { rows: [a] } = await db.query<{ relationship_id: string; program_id: string }>(`
    select a.relationship_id,a.program_id from public.program_assignments a join public.coach_trainees r on r.id=a.relationship_id
    where a.id=$1 and r.coach_id=auth.uid() and a.ended_at is null`, [assignmentId]);
  return a ? { relationshipId: a.relationship_id, planned: await upcoming(db, a.relationship_id, a.program_id) } : null;
}

type SetRow = {
  ordinal: number; reps_planned: number; rpe: string | null; rir: number | null; notes: string | null;
  weight: string | null; reps: number | null; completed: boolean;
};
export type RecordItem = {
  id: string; name: string; instead: string | null; bonus: boolean; groupType: string; sets: SetRow[];
  previous: { at: string; sets: { ordinal: number; weight: string | null; reps: number | null }[] } | null;
};
export type WorkoutRecord = {
  id: string;
  /** What still waits on Today about this workout. */
  alerts: string[];
  title: string; at: string; state: string; version: number; group: string | null; finishedAt: string | null; items: RecordItem[];
  pains: { id: string; notes: string }[];
};

/** What a trainee did in one workout. Row level security lets a coach read her own active trainees only. */
export function workoutRecord(relationshipId: string, calendarId: string) {
  return asUser(async (db): Promise<WorkoutRecord | null> => {
    const { rows: [w] } = await db.query<{ title: string; at: Date; state: string; version: number; group: string | null; session: string | null; finished: Date | null }>(`
      select ${workoutName("a", "c")} as title,c.scheduled_at as at,c.state,a.program_version as version,s.id as session,s.finished_at as finished,
        (select g.label from public.group_session_participants gp join public.group_sessions g on g.id=gp.group_session_id
         where gp.calendar_workout_id=c.id and gp.removed_at is null) as "group"
      from public.calendar_workouts c join public.coach_trainees r on r.id=c.relationship_id and r.coach_id=auth.uid()
      join public.program_assignments a on a.id=c.assignment_id left join public.workout_sessions s on s.calendar_workout_id=c.id
      where c.id=$1 and c.relationship_id=$2`, [calendarId, relationshipId]);
    if (!w) return null;
    const alerts = !w.session ? [] : (await db.query<{ id: string }>(`select id from public.notifications where recipient_id=auth.uid() and relationship_id=$1
      and kind in ('workout_completed','workout_partial') and dedupe_key=$2 and read_at is null`, [relationshipId, w.session])).rows.map((n) => n.id);
    const { rows: pains } = await db.query<{ id: string; notes: string }>(
      "select id,notes from public.pain_reports where calendar_workout_id=$1 and relationship_id=$2 order by created_at,id", [calendarId, relationshipId]);
    const items = !w.session ? [] : (await db.query<{ id: string; name: string; instead: string | null; bonus: boolean; type: string; sets: SetRow[] }>(`
      select i.id,i.display_name as name,i.kind='bonus' as bonus,i.group_type as type,
        case when i.exercise_id<>i.prescribed_exercise_id then i.prescribed_display_name end as instead,
        (select jsonb_agg(jsonb_build_object('ordinal',s.ordinal,'reps_planned',s.prescribed_reps,'rpe',s.rpe::text,'rir',s.rir,'notes',s.notes,
          'weight',trim_scale(s.weight_kg)::text,'reps',s.reps,'completed',s.completed) order by s.ordinal)
         from public.workout_sets s where s.session_id=i.session_id and s.item_id=i.id) as sets
      from public.workout_items i where i.session_id=$1 order by i.group_order,i.exercise_order`, [w.session])).rows;
    const { rows: before } = !w.session ? { rows: [] } : await db.query<{ id: string; at: Date; ordinal: number; weight: string | null; reps: number | null }>(`
      select distinct on (i.id,p.set_ordinal) i.id,p.past_at as at,p.set_ordinal as ordinal,trim_scale(p.weight_kg)::text as weight,p.reps
      from public.workout_items i cross join lateral public.prior_exercise_performance_v1(i.session_id,i.id) p
      where i.session_id=$1 order by i.id,p.set_ordinal,(p.item_order=i.group_order) desc,p.item_order,p.exercise_order`, [w.session]);
    return {
      id: calendarId, alerts, title: w.title, at: w.at.toISOString(), state: w.state, version: w.version, group: w.group, finishedAt: w.finished?.toISOString() ?? null, pains,
      items: items.map(({ type, ...i }) => {
        const past = before.filter((p) => p.id === i.id);
        return { ...i, groupType: type, sets: i.sets ?? [], previous: past.length ? { at: past[0].at.toISOString(), sets: past.map(({ ordinal, weight, reps }) => ({ ordinal, weight, reps })) } : null };
      }),
    };
  });
}
