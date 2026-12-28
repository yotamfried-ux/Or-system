import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { asUser } from "./trainee";
import { currentLink } from "./app-origin";
import { workoutName } from "./coach-training";
import { searchTerm, searchText } from "./exercise-catalog";
import { demoFile } from "@/lib/demo-file";
import { demoFor } from "@/lib/demos";
import { localDate, localMidnightUtc } from "@/lib/dates";
import { recommend } from "@/lib/programs/training";
import type { StoredWorkout, Workout } from "@/lib/programs/model";

/** The identity a workout has for good. Versions from before workouts had one get it from the program and the letter,
 *  the same way as or_private.workout_identity, so that both sides mean the same workout. */
export function identityOf(programId: string, workout: { id?: string; key: string }) {
  if (workout.id) return workout.id;
  const h = createHash("md5").update(`${programId}:${workout.key}`).digest("hex");
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
}

const page = (n: number) => Number.isSafeInteger(n) && n > 0 && n < 1_000_000 ? n : 1;
const traineeName = "coalesce(nullif(o.full_name,''),nullif(p.display_name,''),'מתאמן/ת')";

export type Person = { id: string; name: string; program: string | null; count: number; draft: boolean; now: boolean; reasons: string[] };
const PEOPLE = 40;

/** Who to build for: first an open draft and whoever has no program, then whoever has the same one for long. */
export function people(q: string, weeks: number | null, requested: number) {
  return asUser(async (db) => {
    const { rows } = await db.query<Person & { days: number | null; scores: { load?: number; recovery?: number } | null }>(`
      with drafts as materialized (select relationship_id from or_private.program_draft_list()),
      listed as (
        select r.id,${traineeName} as name,a.program,coalesce(a.count,0) as count,a.days,d.relationship_id is not null as draft,s.scores,
          d.relationship_id is not null or a.program is null or a.days>=$2::int*7
            or (jsonb_typeof(s.scores->'load')='number' and (s.scores->'load')>='4'::jsonb)
            or (jsonb_typeof(s.scores->'recovery')='number' and (s.scores->'recovery')<='2'::jsonb) as now
        from public.coach_trainees r join public.profiles p on p.id=r.trainee_id
        left join public.onboarding o on o.relationship_id=r.id left join drafts d on d.relationship_id=r.id
        left join lateral (
          select g.name as program,jsonb_array_length(v.workouts) as count,a.assigned_at,
            (now() at time zone 'Asia/Jerusalem')::date-(a.assigned_at at time zone 'Asia/Jerusalem')::date as days
          from public.program_assignments a join public.programs g on g.id=a.program_id
          join public.program_versions v on v.program_id=a.program_id and v.version=a.program_version
          where a.relationship_id=r.id and a.ended_at is null order by a.assigned_at desc,a.id limit 1
        ) a on true
        left join lateral (
          select c.scores from public.checkins c where c.relationship_id=r.id
            and c.submitted_at>=greatest(a.assigned_at,now()-interval '30 days') order by c.submitted_at desc limit 1
        ) s on true
        where r.coach_id=auth.uid() and r.active and ($1='%%' or o.full_name ilike $1 escape '!' or p.display_name ilike $1 escape '!')
      )
      select * from listed order by now desc nulls last,draft desc,(program is null) desc,days desc nulls last,name,id limit $3 offset $4`,
    [searchTerm(q), weeks, PEOPLE + 1, (page(requested) - 1) * PEOPLE]);
    return {
      more: rows.length > PEOPLE,
      people: rows.slice(0, PEOPLE).map(({ days, scores, now, ...p }) => ({ ...p, now: !!now, reasons: p.program ? recommend(weeks, days ?? 0, scores) : [] })),
    };
  });
}

export type Reusable = { id: string; name: string; count: number };
export const reusablePrograms = (requested: number) => asUser(async (db) => {
  const { rows } = await db.query<Reusable & { total: number }>(`
    select p.id,p.name,jsonb_array_length(v.workouts) as count,count(*) over()::int as total
    from public.programs p join public.program_versions v on v.program_id=p.id and v.version=p.latest_version
    where p.coach_id=auth.uid() and p.reusable and p.archived_at is null order by p.name,p.id limit 30 offset $1`, [(page(requested) - 1) * 30]);
  return { items: rows.map(({ id, name, count }) => ({ id, name, count })), total: rows[0]?.total ?? 0 };
});

export type Source = { id: string; version: number; name: string; count: number; note: string };
const SOURCES = 30;
/** Programs to copy from: those kept for reuse first, then what other trainees have now, then everything before. */
export async function sources(db: PoolClient, relationshipId: string, q: string, requested: number, only: string | null = null) {
  const { rows } = await db.query<Source & { rank: number; who: string | null; archived: boolean }>(`
    select g.id,g.latest_version as version,g.name,jsonb_array_length(v.workouts) as count,g.archived_at is not null as archived,x.who,
      case when g.reusable and g.archived_at is null then 0 when x.who is not null then 1 else 2 end as rank
    from public.programs g join public.program_versions v on v.program_id=g.id and v.version=g.latest_version
    left join lateral (
      select ${traineeName} as who from public.program_assignments a
      join public.coach_trainees r on r.id=a.relationship_id and r.active and r.coach_id=auth.uid() join public.profiles p on p.id=r.trainee_id
      left join public.onboarding o on o.relationship_id=r.id
      where a.program_id=g.id and a.ended_at is null and a.relationship_id<>$1 order by 1 limit 1
    ) x on true
    where g.coach_id=auth.uid() and ($2='%%' or g.name ilike $2 escape '!' or x.who ilike $2 escape '!') and ($5::uuid is null or g.id=$5)
      and not exists (select 1 from public.program_assignments a where a.program_id=g.id and a.relationship_id=$1 and a.ended_at is null and not g.reusable)
    order by rank,g.updated_at desc,g.id limit $3 offset $4`, [relationshipId, searchTerm(q), SOURCES + 1, (page(requested) - 1) * SOURCES, only]);
  return {
    more: rows.length > SOURCES,
    items: rows.slice(0, SOURCES).map(({ rank, who, archived, ...s }): Source => ({ ...s, note: rank === 0 ? "לשימוש חוזר" : who ? `התוכנית של ${who}` : archived ? "בארכיון" : "תוכנית קודמת" })),
  };
}

export type Current = { assignment: string; program: string; version: number; name: string; since: string; workouts: StoredWorkout[] };
export type SavedDraft = {
  name: string; workouts: Workout[]; deload: boolean; revision: number; editor: string; created_at: string;
  source: "current" | "new" | "copy"; source_program: string | null; source_version: number | null;
};
export type Trainee = { id: string; name: string; current: Current[]; draft: SavedDraft | null };

/** A trainee of this coach, what she has now (the newest first) and the draft that is open for her. */
export async function traineeProgram(db: PoolClient, relationshipId: string): Promise<Trainee | null> {
  const { rows: [head] } = await db.query<{ name: string; draft: SavedDraft | null }>(`
    select ${traineeName} as name,or_private.read_program_draft(r.id) as draft from public.coach_trainees r join public.profiles p on p.id=r.trainee_id
    left join public.onboarding o on o.relationship_id=r.id where r.id=$1 and r.coach_id=auth.uid() and r.active`, [relationshipId]);
  if (!head) return null;
  const { rows } = await db.query<Omit<Current, "since"> & { since: Date }>(`
    select a.id as assignment,a.program_id as program,a.program_version as version,v.name,a.assigned_at as since,v.workouts
    from public.program_assignments a join public.program_versions v on v.program_id=a.program_id and v.version=a.program_version
    where a.relationship_id=$1 and a.ended_at is null order by a.assigned_at desc,a.id`, [relationshipId]);
  return { id: relationshipId, name: head.name, draft: head.draft, current: rows.map((r) => ({ ...r, since: r.since.toISOString() })) };
}

export async function storedVersion(db: PoolClient, programId: string, version: number) {
  const { rows } = await db.query<{ name: string; workouts: StoredWorkout[] }>(`
    select v.name,v.workouts from public.program_versions v join public.programs p on p.id=v.program_id and p.coach_id=auth.uid()
    where v.program_id=$1 and v.version=$2`, [programId, version]);
  return rows[0] ?? null;
}

export type Booked = { id: string; name: string; at: string; matches: boolean };
export type Sending = { replaces: { id: string; name: string }[]; booked: Booked[] };

/** What sending the draft changes: the programs it replaces, and every date ahead with whether it has a workout to move to. */
export async function sendingImpact(db: PoolClient, relationshipId: string, identities: string[]): Promise<Sending> {
  const { rows: replaces } = await db.query<{ id: string; name: string }>(`
    select a.id,p.name from public.program_assignments a join public.programs p on p.id=a.program_id
    where a.relationship_id=$1 and a.ended_at is null order by a.id`, [relationshipId]);
  const { rows } = await db.query<{ id: string; name: string; at: Date; program: string; workout: { id?: string; key: string } | null }>(`
    select c.id,c.scheduled_at as at,a.program_id as program,${workoutName("a", "c")} as name,
      (select w from public.program_versions v,jsonb_array_elements(v.workouts) w
        where v.program_id=a.program_id and v.version=a.program_version and w->>'key'=c.workout_key limit 1) as workout
    from public.calendar_workouts c join public.program_assignments a on a.id=c.assignment_id
    where c.relationship_id=$1 and (a.ended_at is null or a.replaced_by is not null) and c.state='planned' and c.scheduled_at>=$2 and c.fixed_day is null
    order by c.scheduled_at,c.id`, [relationshipId, localMidnightUtc(localDate(new Date()))]);
  return { replaces, booked: rows.map(({ id, name, at, program, workout }) => ({ id, name, at: at.toISOString(), matches: !!workout && identities.includes(identityOf(program, workout)) })) };
}

/** After sending: how many dates have the new program, and which stayed with the one before. */
export async function sentOutcome(db: PoolClient, relationshipId: string, assignmentId: string) {
  const { rows: [a] } = await db.query<{ name: string; workouts: StoredWorkout[] }>(`
    select p.name,v.workouts from public.program_assignments a join public.programs p on p.id=a.program_id
    join public.program_versions v on v.program_id=a.program_id and v.version=a.program_version
    where a.id=$1 and a.relationship_id=$2 and a.ended_at is null`, [assignmentId, relationshipId]);
  if (!a) return null;
  const { rows: [{ ahead }] } = await db.query<{ ahead: number }>("select count(*)::int as ahead from public.calendar_workouts where assignment_id=$1 and fixed_day is not null and state='planned'", [assignmentId]);
  const { rows } = await db.query<{ id: string; name: string; at: Date; moved: boolean }>(`
    select c.id,c.scheduled_at as at,c.assignment_id=$2 as moved,${workoutName("a", "c")} as name
    from public.calendar_workouts c join public.program_assignments a on a.id=c.assignment_id
    where c.relationship_id=$1 and (a.ended_at is null or a.replaced_by is not null) and c.state='planned' and c.scheduled_at>=$3 and c.fixed_day is null
    order by c.scheduled_at,c.id`, [relationshipId, assignmentId, localMidnightUtc(localDate(new Date()))]);
  return { program: a.name, fixed: a.workouts.filter((w) => w.days?.length).map((w) => ({ key: w.key, name: w.name, days: w.days! })), workouts: a.workouts.length, ahead, moved: rows.filter((r) => r.moved).length, kept: rows.filter((r) => !r.moved).map((r) => ({ id: r.id, name: r.name, at: r.at.toISOString() })) };
}

export type Choice = { id: string; name: string; area: string; gear: string; image: string | null; video: boolean; archived: boolean };
type ChoiceRow = Omit<Choice, "image"> & { name_en: string };
const columns = `e.id,e.name,e.name_en,e.category as area,array_to_string(e.equipment,' · ') as gear,e.archived_at is not null as archived,
  exists(select 1 from public.exercise_videos v where v.exercise_id=e.id and v.reviewed_at is not null and v.withdrawn_at is null) as video`;
const choice = ({ name_en, ...row }: ChoiceRow): Choice => { const slug = demoFor(name_en, row.name); return { ...row, image: slug && demoFile(slug, "png") }; };

export type ExerciseInfo = { how: string; points: string[]; mistakes: string[]; muscles: string; nameEn: string; gear: string; area: string; demo: string | null; video: string | null };
const lines = (text: string) => text.split(/\s*[·\n]\s*/).map((t) => t.trim()).filter(Boolean);
export async function exerciseDetails(db: PoolClient, id: string): Promise<ExerciseInfo | null> {
  const { rows: [x] } = await db.query<{ name: string; name_en: string; how: string; points: string; mistakes: string; muscles: string; gear: string; area: string; video: string | null }>(`
    select e.name,e.name_en,e.instructions as how,e.key_points as points,e.common_mistakes as mistakes,e.muscles,array_to_string(e.equipment,' · ') as gear,e.category as area,
      (select v.url from public.exercise_videos v where v.exercise_id=e.id and v.reviewed_at is not null and v.withdrawn_at is null order by v.reviewed_at desc,v.id limit 1) as video
    from public.exercises e where e.id=$1 and e.coach_id=auth.uid()`, [id]);
  return x ? { how: x.how.replace(/^לדוגמה:\s*/, "").trim(), points: lines(x.points), mistakes: lines(x.mistakes), muscles: x.muscles, nameEn: x.name_en, gear: x.gear, area: x.area, demo: demoFor(x.name_en, x.name), video: x.video && currentLink(x.video) } : null;
}

/** The exercises that are in the draft already, archived ones included. */
export const exercisesOf = async (db: PoolClient, ids: string[]) => !ids.length ? [] :
  (await db.query<ChoiceRow>(`select ${columns} from public.exercises e where e.coach_id=auth.uid() and e.id=any($1::uuid[])`, [ids])).rows.map(choice);

export const areasOf = async (db: PoolClient) =>
  (await db.query<{ category: string }>("select distinct category from public.exercises where coach_id=auth.uid() and archived_at is null order by category limit 60")).rows.map((r) => r.category);

const CHOICES = 60;
/** What the picker shows: a search in the whole library, one body area, or what went into the last programs. */
export async function exerciseChoices(db: PoolClient, q: string, area: string, requested: number) {
  if (!q && !area) {
    const { rows } = await db.query<ChoiceRow>(`
      with recent as (
        select v.workouts,v.published_at from public.program_versions v join public.programs p on p.id=v.program_id and p.coach_id=auth.uid()
        order by v.published_at desc limit 12
      ), used as (
        select (x#>>'{}')::uuid as id,max(published_at) as at,count(*) as times from recent,
          jsonb_path_query(recent.workouts,'$[*].groups[*].exercises[*].exercise_id') x group by 1
      )
      select ${columns} from used u join public.exercises e on e.id=u.id and e.coach_id=auth.uid() and e.archived_at is null
      order by u.at desc,u.times desc,e.name,e.id limit 24`);
    return { items: rows.map(choice), more: false };
  }
  const { rows } = await db.query<ChoiceRow>(`
    select ${columns} from public.exercises e where e.coach_id=auth.uid() and e.archived_at is null
      and ($1='%%' or ${searchText} ilike $1 escape '!' or array_to_string(e.equipment,' ') ilike $1 escape '!') and ($2='' or e.category=$2)
    order by e.name,e.id limit $3 offset $4`, [searchTerm(q), q ? "" : area, CHOICES + 1, (page(requested) - 1) * CHOICES]);
  return { items: rows.slice(0, CHOICES).map(choice), more: rows.length > CHOICES };
}

/** New identities for workouts of a program she does not have yet: the first one takes the place of her first, and so on. */
export function identitiesFor(current: Current | undefined, count: number) {
  return Array.from({ length: count }, (_, i) => current?.workouts[i] ? identityOf(current.program, current.workouts[i]) : randomUUID());
}
