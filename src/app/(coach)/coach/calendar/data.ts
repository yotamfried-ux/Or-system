import "server-only";
import type { PoolClient } from "pg";
import { formatTime, localDate, localRangeToUtc } from "@/lib/dates";
import { minuteOf, type Hours, type Kind } from "@/lib/calendar";
import { messageOf } from "@/lib/rpc";
import { workoutName } from "@/server/coach-training";
import { recordHref } from "./state";

/** One thing on the calendar. A group stands once, and its people are inside it. */
export type Entry = {
  id: string; type: "workout" | "group"; members: string[]; day: string; start: number; minutes: number; hasTime: boolean; kind: Kind;
  name: string; workout: string; state: string; revision: number; rel: string | null; series: boolean; people: number;
  /** Why a cancelled one cannot come back, when it cannot. */
  stays: string | null; record: string | null; key: string | null;
};
export type Person = {
  rel: string; name: string; kind: Kind; group: boolean;
  programs: { id: string; name: string; last: { key: string; time: string } | null; workouts: { key: string; name: string }[] }[];
};
export type Rules = { hours?: Hours; closed: string[]; minutes: number };

const LIMIT = 1000;
const place = (at: Date) => ({ day: localDate(at), start: minuteOf(formatTime(at)) });

export async function loadRules(db: PoolClient): Promise<Rules> {
  const { rows: [r] } = await db.query<{ s: { session_minutes?: number; exception_dates?: string[]; modes?: { personal?: { availability?: Hours } } } | null }>(
    "select business_settings_v1('booking')#>'{current,settings}' as s");
  return { hours: r?.s?.modes?.personal?.availability, closed: r?.s?.exception_dates ?? [], minutes: r?.s?.session_minutes ?? 60 };
}

export async function loadEntries(db: PoolClient, coachId: string, from: string, to: string): Promise<{ entries: Entry[]; more: boolean }> {
  const range = localRangeToUtc(from, to);
  // Ended programs keep their names here. Rows are limited before the program is read.
  const { rows } = await db.query<{ id: string; rel: string; at: Date; minutes: number; has_time: boolean; kind: Kind; state: string; revision: number; series: boolean; name: string; workout: string; key: string; stays: string | null }>(`
    with visible as materialized (
      select c.*,t.trainee_id from calendar_workouts c join coach_trainees t on t.id=c.relationship_id
      where c.scheduled_at>=$1 and c.scheduled_at<$2 and t.coach_id=$3
        and not exists(select 1 from group_session_participants gp where gp.calendar_workout_id=c.id and gp.removed_at is null)
      order by c.state='cancelled',c.scheduled_at,c.id limit ${LIMIT + 1})
    select c.id,c.relationship_id as rel,c.scheduled_at as at,c.duration_minutes as minutes,c.has_time,c.kind,c.state,c.revision::int,c.workout_key as key,
      (c.series_id is not null and exists(select 1 from calendar_workouts s where s.series_id=c.series_id and s.id<>c.id and s.state='planned' and s.scheduled_at>=now())) as series,
      coalesce(p.display_name,'מתאמנת') as name,${workoutName("a", "c")} as workout,
      case when c.state='cancelled' then or_private.calendar_restorable(c.id) end as stays
    from visible c left join profiles p on p.id=c.trainee_id join program_assignments a on a.id=c.assignment_id
    order by c.scheduled_at,c.id`, [range.from, range.to, coachId]);
  const { rows: groups } = await db.query<{ id: string; label: string; at: Date; minutes: number; state: string; revision: number; members: string[]; done: boolean }>(`
    select g.id,g.label,g.scheduled_at as at,g.duration_minutes as minutes,g.state,g.revision::int,
      array(select gp.relationship_id::text from group_session_participants gp where gp.group_session_id=g.id and gp.removed_at is null) as members,
      exists(select 1 from group_session_participants gp join calendar_workouts c on c.id=gp.calendar_workout_id
        where gp.group_session_id=g.id and gp.removed_at is null and c.state in ('completed','partial')) as done
    from group_sessions g where g.coach_id=$1 and g.scheduled_at>=$2 and g.scheduled_at<$3 order by g.scheduled_at,g.id limit 300`, [coachId, range.from, range.to]);
  const today = localDate(new Date());
  const shown = (state: string, day: string) => state === "planned" && day < today ? "missed" : state;
  return {
    more: rows.length > LIMIT,
    entries: [
      ...groups.map((g): Entry => { const p = place(g.at); return { ...p, id: g.id, type: "group", members: g.members, minutes: g.minutes, hasTime: true, kind: "coach", name: g.label, workout: "",
        state: g.state === "planned" && g.done ? "completed" : g.state === "planned" && p.day < today && g.members.length > 0 ? "missed" : g.state, revision: g.revision, rel: null, series: false, people: g.members.length,
        stays: g.state === "cancelled" ? "אימון קבוצתי שבוטל לא חוזר. אפשר לקבוע חדש." : null, record: null, key: null }; }),
      ...rows.slice(0, LIMIT).map((x): Entry => { const p = place(x.at); return { ...p, id: x.id, type: "workout", members: [x.rel], minutes: x.minutes, hasTime: x.has_time, kind: x.kind, name: x.name, workout: x.workout,
        state: shown(x.state, p.day), revision: x.revision, rel: x.rel, series: x.series, people: 0, stays: x.stays && messageOf(x.stays), record: recordHref(x.rel, x.id, x.state), key: x.key }; }),
    ].sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start || a.id.localeCompare(b.id)),
  };
}

/** Everyone the coach trains, to choose whose workouts to show. */
export async function loadNames(db: PoolClient, coachId: string) {
  return (await db.query<{ rel: string; name: string }>(`select t.id as rel,coalesce(p.display_name,'מתאמנת') as name from coach_trainees t
    left join profiles p on p.id=t.trainee_id where t.active and t.coach_id=$1 order by name,t.id limit 1000`, [coachId])).rows;
}

/** People to book for, by name. Those without a program come as well, so that the screen can say why they cannot be booked. */
export async function findPeople(db: PoolClient, coachId: string, q: string, rel: string | null): Promise<Person[]> {
  return (await db.query<Person>(`
    select t.id as rel,coalesce(p.display_name,'מתאמנת') as name,
      coalesce((select case when m.tier in ('personal','group') then 'coach' else 'self' end from memberships m where m.relationship_id=t.id and m.status='active'
        order by (m.starts_on<=current_date) desc,m.starts_on desc limit 1),'self') as kind,
      exists(select 1 from memberships m where m.relationship_id=t.id and m.status='active' and m.tier='group') as "group",
      coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',pr.name,
          'last',(select jsonb_build_object('key',c.workout_key,'time',case when c.has_time then to_char(c.scheduled_at at time zone 'Asia/Jerusalem','HH24:MI') end) from calendar_workouts c
            where c.relationship_id=t.id and c.assignment_id=a.id and c.state<>'cancelled' order by c.scheduled_at desc,c.id desc limit 1),
          'workouts',(select coalesce(jsonb_agg(jsonb_build_object('key',w->>'key','name',w->>'name') order by n),'[]') from jsonb_array_elements(v.workouts) with ordinality x(w,n))) order by a.assigned_at desc,a.id)
        from program_assignments a join programs pr on pr.id=a.program_id join program_versions v on v.program_id=a.program_id and v.version=a.program_version
        where a.relationship_id=t.id and a.ended_at is null),'[]') as programs
    from coach_trainees t left join profiles p on p.id=t.trainee_id
    where t.active and t.coach_id=$1 and ($3::uuid is null or t.id=$3) and ($2='' or strpos(lower(p.display_name),lower($2))>0)
    order by exists(select 1 from program_assignments a where a.relationship_id=t.id and a.ended_at is null) desc,name,t.id limit 25`, [coachId, q, rel])).rows;
}

export type GroupDetails = {
  id: string; label: string; revision: number; state: string; ahead: boolean; started: boolean; capacity: number | null;
  people: { id: string; rel: string; name: string; workout: string; state: string; record: string | null }[];
  /** Who may still join: an active group membership that covers the date. */
  options: { rel: string; name: string; assignmentId: string; programName: string; workouts: { key: string; name: string }[] }[];
  noProgram: { rel: string; name: string }[];
};

export async function loadGroup(db: PoolClient, id: string, coachId: string): Promise<(GroupDetails & { at: Date }) | null> {
  const { rows: [group] } = await db.query<{ id: string; label: string; at: Date; state: string; revision: number }>(
    "select id,label,scheduled_at as at,state,revision::int from group_sessions where id=$1 and coach_id=$2", [id, coachId]);
  if (!group) return null;
  const { rows: people } = await db.query<{ id: string; rel: string; name: string; workout: string; state: string }>(`
    select c.id,gp.relationship_id as rel,coalesce(p.display_name,'מתאמנת') as name,c.state,${workoutName("a", "c")} as workout
    from group_session_participants gp join calendar_workouts c on c.id=gp.calendar_workout_id
    join coach_trainees t on t.id=gp.relationship_id left join profiles p on p.id=t.trainee_id
    join program_assignments a on a.id=c.assignment_id
    where gp.group_session_id=$1 and gp.removed_at is null order by name,c.id`, [id]);
  // The database checks the membership again.
  const { rows: members } = await db.query<Omit<GroupDetails["options"][number], "assignmentId"> & { assignmentId: string | null }>(`
    select t.id as rel,coalesce(p.display_name,'מתאמנת') as name,a.id as "assignmentId",pr.name as "programName",
      coalesce((select jsonb_agg(jsonb_build_object('key',w->>'key','name',w->>'name') order by n) from jsonb_array_elements(v.workouts) with ordinality x(w,n)),'[]') as workouts
    from coach_trainees t left join profiles p on p.id=t.trainee_id
    left join program_assignments a on a.relationship_id=t.id and a.ended_at is null
    left join programs pr on pr.id=a.program_id
    left join program_versions v on v.program_id=a.program_id and v.version=a.program_version
    where t.active and t.coach_id=$2
      and exists(select 1 from memberships m where m.relationship_id=t.id and m.status='active' and m.tier='group'
        and m.starts_on<=timezone('Asia/Jerusalem',$3::timestamptz)::date and m.ends_on>timezone('Asia/Jerusalem',$3::timestamptz)::date)
      and not exists(select 1 from group_session_participants gp where gp.group_session_id=$1 and gp.relationship_id=t.id and gp.removed_at is null)
    order by name,t.id,a.assigned_at desc limit 200`, [id, coachId, group.at]);
  const { rows: [policy] } = await db.query<{ capacity: number | null }>(
    "select (business_settings_v1('booking')#>>'{current,settings,modes,group,capacity}')::int as capacity");
  return { ...group, ahead: group.at > new Date(), started: people.some((x) => !["planned", "cancelled"].includes(x.state)), capacity: policy?.capacity ?? null,
    people: people.map((x) => ({ ...x, record: recordHref(x.rel, x.id, x.state) })),
    options: members.filter((m): m is GroupDetails["options"][number] => m.assignmentId !== null),
    noProgram: members.filter((m) => !m.assignmentId).map(({ rel, name }) => ({ rel, name })) };
}
