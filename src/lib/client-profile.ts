import "server-only";
import { asUser } from "@/server/trainee";
import { requestDb } from "./db/server";
import { DataError, must } from "./db/must";
import { coachClientById } from "./coach";

export type PainItem = { id: string; notes: string; createdAt: string; calendarWorkoutId: string | null; notificationId: string | null };
export type ProfileWorkout = { id: string; scheduledAt: string; state: string; workoutKey: string | null; /** Null for a workout without a program. */ assignmentId: string | null; missed: boolean; revision: number };
export type ClientProfile = Awaited<ReturnType<typeof loadClientProfile>>;

export const profileSections = ["pains","open","programs","future","past","checks","measures"] as const;
export type ProfileSection = (typeof profileSections)[number];
export type ProfileQuery = Partial<Record<ProfileSection,string>> & {pain?:string;tab?:string;checkin?:string;workout?:string};
const size=20;

type Assignment = {id:string;programId:string;version:number;name:string;workouts:{key:string;name:string;days?:number[]}[]};

const mapW = (w: { id: string; scheduled_at: string; state: string; workout_key: string | null; assignment_id: string | null; missed_at: string | Date | null; revision: number }): ProfileWorkout => ({ id: w.id, scheduledAt: w.scheduled_at, state: w.state, workoutKey: w.workout_key, assignmentId: w.assignment_id, missed: w.missed_at !== null, revision: w.revision });

/** Everything the coach sees about one trainee, under RLS. Health declarations are NOT readable by the coach (backend policy: trainee-only). */
export async function loadClientProfile(relationshipId: string, query:ProfileQuery={}) {
  const storeDb = await requestDb();
  const client = await coachClientById(relationshipId);
  if (!client) return null;
  const now = new Date().toISOString();
  const pages=Object.fromEntries(profileSections.map(key=>{
    const v=query[key];
    return [key,typeof v==="string" && /^[1-9]\d{0,6}$/.test(v) ? Number(v) : 1];
  })) as Record<ProfileSection,number>;
  // Fixed weekdays book weeks ahead, so the coming workouts are shown a few at a time.
  const sizeOf=(key:ProfileSection)=>key==="future"?8:size;
  const offset=(key:ProfileSection)=>(pages[key]-1)*sizeOf(key);
  const focus=typeof query.pain==="string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(query.pain) ? query.pain : null;
  const checkId=typeof query.checkin==="string" &&
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(query.checkin) ? query.checkin : null;
  // Locate the alert's questionnaire in the same stable order as the history.
  if(checkId && !query.checks) {
    const result=await asUser(db=>db.query<{page:number}>(`
      select (count(*)/$3+1)::int as page
      from checkins c join checkins target on target.relationship_id=c.relationship_id
      where target.id=$2 and c.relationship_id=$1 and
        (c.scheduled_at>target.scheduled_at or (c.scheduled_at=target.scheduled_at and c.id<target.id))`,
      [relationshipId,checkId,size]));
    pages.checks=result.rows[0].page;
  }
  const checkQuery=storeDb.from("checkins").select("id, status, scheduled_date, submitted_at, weight_kg, previous_weight_kg, average_steps, planned_workouts, completed_workouts, partial_workouts, scores, worked, challenge, outlook, preparation, protein_goal, protein_grams, pain, pain_notes").eq("relationship_id",relationshipId);
  const [pains, open, assigns, upcoming, past, checkins, metrics, membership] = await Promise.all([
    asUser(db=>db.query<PainItem>(`
      with visible as materialized (
        select id,notes,created_at,calendar_workout_id,relationship_id from pain_reports
        where relationship_id=$1 order by created_at desc,id limit $2 offset $3
      )
      select p.id,p.notes,to_char(p.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt",
             p.calendar_workout_id as "calendarWorkoutId",n.id as "notificationId"
      from visible p left join notifications n on n.relationship_id=p.relationship_id
        and n.dedupe_key='pain-report:'||p.id::text and n.kind='pain_reported' and n.read_at is null
      order by p.created_at desc,p.id`,[relationshipId,size+1,offset("pains")])),
    // Page unread reports independently so later read reports cannot hide a still-open alert.
    asUser(db=>db.query<PainItem>(`
      select p.id,p.notes,to_char(p.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt",
             p.calendar_workout_id as "calendarWorkoutId",n.id as "notificationId"
      from notifications n join pain_reports p on p.relationship_id=n.relationship_id and n.dedupe_key='pain-report:'||p.id::text
      where n.relationship_id=$1 and n.kind='pain_reported' and n.read_at is null
      order by (p.id=$2::uuid) desc,p.created_at desc,p.id limit $3 offset $4`,
      [relationshipId,focus,size+1,offset("open")])),
    storeDb.from("program_assignments").select("id, program_id, program_version, assigned_at").eq("relationship_id", relationshipId).is("ended_at", null).order("assigned_at", { ascending: false }).order("id").limit(size+1).offset(offset("programs")),
    storeDb.from("calendar_workouts").select("id, scheduled_at, state, workout_key, assignment_id, missed_at, revision").eq("relationship_id", relationshipId).gte("scheduled_at", now).in("state", ["planned", "in_progress"]).order("scheduled_at").order("id").limit(sizeOf("future")+1).offset(offset("future")),
    // A workout done before its hour is history as well.
    asUser(db=>db.query<Parameters<typeof mapW>[0]>(`
      select id,to_char(scheduled_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as scheduled_at,state,workout_key,assignment_id,revision::int as revision
      from calendar_workouts where relationship_id=$1 and (scheduled_at<$2 or state in ('completed','partial'))
      order by calendar_workouts.scheduled_at desc,id limit $3 offset $4`,[relationshipId,now,size+1,offset("past")])),
    checkQuery.order("scheduled_at", { ascending: false }).order("id").limit(size+1).offset(offset("checks")),
    storeDb.from("progress_metrics").select("measured_on, updated_at, weight_kg, steps, body_fat_percent, note, circumferences_cm").eq("relationship_id", relationshipId).order("measured_on", { ascending: false }).limit(size+1).offset(offset("measures")),
    storeDb.rpc("membership_summary_v1", { p_relationship_id: relationshipId }),
  ]);
  const more={} as Record<ProfileSection,boolean>;
  function page<T>(key:ProfileSection,rows:T[]) {
    more[key]=rows.length>sizeOf(key);
    return rows.slice(0,sizeOf(key));
  }
  const visibleChecks=page("checks",must(checkins,true)??[]);
  const keys=visibleChecks.map(c=>"checkin-pain:"+c.id);
  const painAlerts=keys.length ? must(await storeDb.from("notifications").select("id, dedupe_key")
    .eq("relationship_id",relationshipId).eq("kind","checkin_pain").is("read_at",null)
    .in("dedupe_key",keys),true)??[] : [];
  const active=page("programs",must(assigns,true)??[]);
  const next=page("future",must(upcoming,true)??[]);
  const previous=page("past",past.rows);
  const ids=[...new Set([...active.map(a=>a.id),...[...next,...previous].map(w=>w.assignment_id)])];
  const versions=ids.length ? await asUser(async db=>(await db.query<Assignment>(`
    select a.id,a.program_id as "programId",a.program_version as version,coalesce(p.name,'תוכנית') as name,
           coalesce((select jsonb_agg(jsonb_build_object('name',w->>'name','key',w->>'key','days',w->'days') order by n)
              from jsonb_array_elements(v.workouts) with ordinality t(w,n)),'[]') as workouts
    from program_assignments a left join programs p on p.id=a.program_id
    left join program_versions v on v.program_id=a.program_id and v.version=a.program_version
    where a.relationship_id=$1 and a.id=any($2::uuid[])`,[relationshipId,ids])).rows) : [];
  // membership_summary_v1 raises when there is no membership; that is a state, not a failure
  if (membership.error && !/membership/.test(membership.error.message)) throw new DataError(membership.error.code ?? "unknown");
  return {
    client,
    pages,more,versions,
    open:page("open",open.rows),
    pains:page("pains",pains.rows),
    assignments:active.flatMap(a=>versions.filter(v=>v.id===a.id)),
    upcoming:next.map(mapW),
    past:previous.map(mapW),
    checkins:visibleChecks.map(c=>({...c,painAlert:painAlerts.find(a=>a.dedupe_key==="checkin-pain:"+c.id)?.id})),
    metrics:page("measures",must(metrics,true)??[]),
    membership: membership.error ? null : (membership.data as Record<string, unknown> | null),
  };
}

export function workoutLabel(p: Pick<ClientProfile & object, "versions">, assignmentId: string | null, key: string | null) {
  if (!assignmentId) return "אימון פרונטלי";
  return p.versions.find((a) => a.id === assignmentId)?.workouts.find((w) => w.key === key)?.name ?? `אימון ${key}`;
}
