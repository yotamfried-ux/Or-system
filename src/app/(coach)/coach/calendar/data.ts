import "server-only";
import type { PoolClient } from "pg";
import { formatTime, localDate, localRangeToUtc } from "@/lib/dates";
import { minuteOf, usualLengths, type Hours, type Kind } from "@/lib/calendar";
import { messageOf } from "@/lib/rpc";
import { workoutName } from "@/server/coach-training";
import { recordHref } from "./state";

/** One thing on the calendar. A group stands once, and its people are inside it. */
export type Entry = {
  id: string; type: "workout" | "group"; members: string[]; day: string; start: number; minutes: number; hasTime: boolean; kind: Kind;
  name: string; workout: string; state: string; revision: number; rel: string | null; series: boolean; people: number;
  /** Why a cancelled one cannot come back, when it cannot. */
  stays: string | null; record: string | null; key: string | null;
  /** Without a program: the coach says whether it took place. */
  open: boolean;
  /** The trainee moved it, and the coach has not answered yet: when it was before. */
  was: string | null;
  /** People who asked to join a group and wait for the coach. */
  asks: number;
};
export type Person = {
  rel: string; name: string; kind: Kind;
  /** The hour of the last workout with the coach. */
  lastTime: string | null;
  programs: { id: string; name: string; last: { key: string; time: string | null } | null; workouts: { key: string; name: string }[] }[];
};
export type Rules = { hours?: Hours; closed: string[]; minutes: number; lengths: number[]; capacity: number | null;
  /** How the last group workout was opened, to start the next one from. */
  last: SignUp };
/** Who may sign up: nobody, everybody with a group membership, or those the coach approves. Without a number the general rule holds. */
export type SignUp = { signUp: "open" | "approval" | null; capacity: number | null };

const LIMIT = 1000;
const place = (at: Date) => ({ day: localDate(at), start: minuteOf(formatTime(at)) });

export async function loadRules(db: PoolClient): Promise<Rules> {
  const { rows: [r] } = await db.query<{ s: { session_minutes?: number; session_lengths?: number[]; exception_dates?: string[]; modes?: { personal?: { availability?: Hours }; group?: { capacity?: number | null } } } | null }>(
    "select business_settings_v1('booking')#>'{current,settings}' as s");
  const { rows: [last] } = await db.query<SignUp>("select sign_up as \"signUp\",capacity from group_sessions where coach_id=auth.uid() order by created_at desc,id limit 1");
  return { last: last ?? { signUp: null, capacity: null }, hours: r?.s?.modes?.personal?.availability, closed: r?.s?.exception_dates ?? [], ...usualLengths(r?.s), capacity: r?.s?.modes?.group?.capacity ?? null };
}

export async function loadEntries(db: PoolClient, coachId: string, from: string, to: string): Promise<{ entries: Entry[]; more: boolean }> {
  const range = localRangeToUtc(from, to);
  // Ended programs keep their names here. Rows are limited before the program is read.
  const { rows } = await db.query<{ id: string; rel: string; at: Date; minutes: number; has_time: boolean; kind: Kind; state: string; revision: number; series: boolean; name: string; workout: string; key: string | null; stays: string | null; open: boolean; missed: boolean; was: Date | null }>(`
    with visible as materialized (
      select c.*,t.trainee_id from calendar_workouts c join coach_trainees t on t.id=c.relationship_id
      where c.scheduled_at>=$1 and c.scheduled_at<$2 and t.coach_id=$3
        and not exists(select 1 from group_session_participants gp where gp.calendar_workout_id=c.id and gp.removed_at is null)
      order by c.state='cancelled',c.scheduled_at,c.id limit ${LIMIT + 1})
    select c.id,c.relationship_id as rel,c.scheduled_at as at,c.duration_minutes as minutes,c.has_time,c.kind,c.state,c.revision::int,c.workout_key as key,c.assignment_id is null as open,c.missed_at is not null as missed,
      case when c.move_state='waiting' and c.state='planned' and c.scheduled_at>now() then c.move_from end as was,
      (c.series_id is not null and exists(select 1 from calendar_workouts s where s.series_id=c.series_id and s.id<>c.id and s.state='planned' and s.scheduled_at>=now())) as series,
      coalesce(p.display_name,'מתאמנת') as name,${workoutName("a", "c")} as workout,
      case when c.state='cancelled' then or_private.calendar_restorable(c.id) end as stays
    from visible c left join profiles p on p.id=c.trainee_id left join program_assignments a on a.id=c.assignment_id
    order by c.scheduled_at,c.id`, [range.from, range.to, coachId]);
  const { rows: groups } = await db.query<{ id: string; label: string; at: Date; minutes: number; state: string; revision: number; members: string[]; done: boolean; unmarked: boolean; asks: number }>(`
    select g.id,g.label,g.scheduled_at as at,g.duration_minutes as minutes,g.state,g.revision::int,
      array(select gp.relationship_id::text from group_session_participants gp where gp.group_session_id=g.id and gp.removed_at is null) as members,
      exists(select 1 from group_session_participants gp join calendar_workouts c on c.id=gp.calendar_workout_id
        where gp.group_session_id=g.id and gp.removed_at is null and c.state in ('completed','partial')) as done,
      exists(select 1 from group_session_participants gp join calendar_workouts c on c.id=gp.calendar_workout_id
        where gp.group_session_id=g.id and gp.removed_at is null and c.assignment_id is null and c.state='planned' and c.missed_at is null) as unmarked,coalesce(q.n,0) as asks
    from group_sessions g left join (select group_id,count(*)::int as n from or_private.group_requests_of() where state='asked' group by group_id) q on q.group_id=g.id
    where g.coach_id=$1 and g.scheduled_at>=$2 and g.scheduled_at<$3 order by g.scheduled_at,g.id limit 300`, [coachId, range.from, range.to]);
  const today = localDate(new Date());
  const shown = (state: string, day: string, open: boolean, missed: boolean) => state !== "planned" ? state : missed ? "missed" : day >= today ? state : open ? "unmarked" : "missed";
  return {
    more: rows.length > LIMIT,
    entries: [
      ...groups.map((g): Entry => { const p = place(g.at); return { ...p, id: g.id, type: "group", members: g.members, minutes: g.minutes, hasTime: true, kind: "coach", name: g.label, workout: "",
        state: g.state === "planned" && g.done ? "completed" : g.state === "planned" && p.day < today && g.members.length > 0 ? g.unmarked ? "unmarked" : "missed" : g.state, revision: g.revision, rel: null, series: false, people: g.members.length,
        stays: g.state === "cancelled" ? "אימון קבוצתי שבוטל לא חוזר. אפשר לקבוע חדש." : null, record: null, key: null, open: false, was: null, asks: g.asks }; }),
      ...rows.slice(0, LIMIT).map((x): Entry => { const p = place(x.at); return { ...p, id: x.id, type: "workout", members: [x.rel], minutes: x.minutes, hasTime: x.has_time, kind: x.kind, name: x.name, workout: x.workout,
        state: shown(x.state, p.day, x.open, x.missed), revision: x.revision, rel: x.rel, series: x.series, people: 0, stays: x.stays && messageOf(x.stays), record: x.open ? null : recordHref(x.rel, x.id, x.state), key: x.key, open: x.open, was: x.was && x.was.toISOString(), asks: 0 }; }),
    ].sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start || a.id.localeCompare(b.id)),
  };
}

/** Everyone the coach trains, to choose whose workouts to show. */
export async function loadNames(db: PoolClient, coachId: string) {
  return (await db.query<{ rel: string; name: string }>(`select t.id as rel,coalesce(p.display_name,'מתאמנת') as name from coach_trainees t
    left join profiles p on p.id=t.trainee_id where t.active and t.coach_id=$1 order by name,t.id limit 1000`, [coachId])).rows;
}

/** The programs of a trainee `t` that are in use, newest first, each with the workout planned last. */
const programs = `coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',pr.name,
    'last',(select jsonb_build_object('key',c.workout_key,'time',case when c.has_time then to_char(c.scheduled_at at time zone 'Asia/Jerusalem','HH24:MI') end) from calendar_workouts c
      where c.relationship_id=t.id and c.assignment_id=a.id and c.state<>'cancelled' order by c.scheduled_at desc,c.id desc limit 1),
    'workouts',(select coalesce(jsonb_agg(jsonb_build_object('key',w->>'key','name',w->>'name') order by n),'[]') from jsonb_array_elements(v.workouts) with ordinality x(w,n))) order by a.assigned_at desc,a.id)
  from program_assignments a join programs pr on pr.id=a.program_id join program_versions v on v.program_id=a.program_id and v.version=a.program_version
  where a.relationship_id=t.id and a.ended_at is null),'[]')`;

/** People to book for, by name. Whoever has a program comes first; nobody needs one. */
export async function findPeople(db: PoolClient, coachId: string, q: string, rel: string | null): Promise<Person[]> {
  return (await db.query<Person>(`
    select t.id as rel,coalesce(p.display_name,'מתאמנת') as name,
      coalesce((select case when m.tier in ('personal','group') then 'coach' else 'self' end from memberships m where m.relationship_id=t.id and m.status='active'
        order by (m.starts_on<=timezone('Asia/Jerusalem',now())::date) desc,m.starts_on desc limit 1),'self') as kind,
      (select case when c.has_time then to_char(c.scheduled_at at time zone 'Asia/Jerusalem','HH24:MI') end from calendar_workouts c
        where c.relationship_id=t.id and c.kind='coach' and c.state<>'cancelled' order by c.scheduled_at desc,c.id desc limit 1) as "lastTime",
      ${programs} as programs
    from coach_trainees t left join profiles p on p.id=t.trainee_id
    where t.active and t.coach_id=$1 and ($3::uuid is null or t.id=$3) and ($2='' or strpos(lower(p.display_name),lower($2))>0)
    order by exists(select 1 from program_assignments a where a.relationship_id=t.id and a.ended_at is null) desc,name,t.id limit 25`, [coachId, q, rel])).rows;
}

export type GroupDetails = {
  id: string; label: string; revision: number; state: string; ahead: boolean; started: boolean; capacity: number | null;
  /** What was set for this workout itself. */
  own: SignUp;
  /** Asked, or offered a place, or waiting: in the order they came. */
  requests: { id: string; rel: string; name: string; state: "asked" | "offered" | "waiting"; until: string | null }[];
  people: { id: string; rel: string; name: string; workout: string; state: string; revision: number; open: boolean; missed: boolean; record: string | null }[];
  options: Joiner[];
};
/** Who may join a group: an active group membership that covers the date. The database checks it again. */
export type Joiner = { rel: string; name: string; programs: Person["programs"] };

export async function loadJoiners(db: PoolClient, coachId: string, at: Date | string, groupId: string | null): Promise<Joiner[]> {
  return (await db.query<Joiner>(`
    select t.id as rel,coalesce(p.display_name,'מתאמנת') as name,${programs} as programs
    from coach_trainees t left join profiles p on p.id=t.trainee_id
    where t.active and t.coach_id=$2
      and exists(select 1 from memberships m where m.relationship_id=t.id and m.status='active' and m.tier='group'
        and m.starts_on<=timezone('Asia/Jerusalem',$3::timestamptz)::date and m.ends_on>timezone('Asia/Jerusalem',$3::timestamptz)::date)
      and not exists(select 1 from group_session_participants gp where gp.group_session_id=$1 and gp.relationship_id=t.id and gp.removed_at is null)
    order by name,t.id limit 200`, [groupId, coachId, at])).rows;
}

export async function loadGroup(db: PoolClient, id: string, coachId: string): Promise<(GroupDetails & { at: Date }) | null> {
  const { rows: [group] } = await db.query<{ id: string; label: string; at: Date; state: string; revision: number; sign_up: SignUp["signUp"]; capacity: number | null }>(
    "select id,label,scheduled_at as at,state,revision::int,sign_up,capacity from group_sessions where id=$1 and coach_id=$2", [id, coachId]);
  if (!group) return null;
  const { rows: people } = await db.query<{ id: string; rel: string; name: string; workout: string; state: string; revision: number; open: boolean; missed: boolean }>(`
    select c.id,gp.relationship_id as rel,coalesce(p.display_name,'מתאמנת') as name,c.state,c.revision::int,c.assignment_id is null as open,c.missed_at is not null as missed,${workoutName("a", "c")} as workout
    from group_session_participants gp join calendar_workouts c on c.id=gp.calendar_workout_id
    join coach_trainees t on t.id=gp.relationship_id left join profiles p on p.id=t.trainee_id
    left join program_assignments a on a.id=c.assignment_id
    where gp.group_session_id=$1 and gp.removed_at is null order by name,c.id`, [id]);
  const { rows: [policy] } = await db.query<{ capacity: number | null }>(
    "select (business_settings_v1('booking')#>>'{current,settings,modes,group,capacity}')::int as capacity");
  const { rows: requests } = await db.query<GroupDetails["requests"][number] & { until: Date | null }>("select id,rel,name,state,offer_until as until from or_private.group_requests_of(array[$1::uuid]) order by line", [id]);
  const { sign_up: signUp, capacity, ...base } = group;
  return { ...base, own: { signUp, capacity }, requests: requests.map((x) => ({ ...x, until: x.until && new Date(x.until).toISOString() })), ahead: group.at > new Date(), started: people.some((x) => x.missed || !["planned", "cancelled"].includes(x.state)), capacity: capacity ?? policy?.capacity ?? null,
    people: people.map((x) => ({ ...x, record: x.open ? null : recordHref(x.rel, x.id, x.state) })),
    // Whoever asked is answered above, and not added again below.
    options: (await loadJoiners(db, coachId, group.at, id)).filter((o) => !requests.some((x) => x.state === "asked" && x.rel === o.rel)) };
}
