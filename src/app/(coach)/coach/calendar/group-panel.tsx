import Link from "next/link";
import type { PoolClient } from "pg";
import { formatDate, formatTime, localDate } from "@/lib/dates";
import { workoutName } from "@/server/coach-training";
import { Icon } from "@/components/ui/icons";
import { EnrollGroup, GroupActions, RemoveFromGroup } from "./group-actions";
import type { Option } from "./schedule-form";
import { recordHref, workoutState } from "./state";

export type Group = Awaited<ReturnType<typeof loadGroup>>;

export async function loadGroup(db: PoolClient, id: string, coachId: string) {
  const { rows: [group] } = await db.query<{ id: string; label: string; at: Date; state: string; revision: number }>(
    "select id,label,scheduled_at as at,state,revision::int from group_sessions where id=$1 and coach_id=$2", [id, coachId]);
  if (!group) return null;
  const { rows: people } = await db.query<{ id: string; rel: string; name: string; workout: string; state: string }>(`
    select c.id,gp.relationship_id as rel,coalesce(p.display_name,'מתאמנת') as name,c.state,${workoutName("a", "c")} as workout
    from group_session_participants gp join calendar_workouts c on c.id=gp.calendar_workout_id
    join coach_trainees t on t.id=gp.relationship_id left join profiles p on p.id=t.trainee_id
    join program_assignments a on a.id=c.assignment_id
    where gp.group_session_id=$1 and gp.removed_at is null order by name,c.id`, [id]);
  // Only group memberships can join; the database checks the same again.
  const { rows: members } = await db.query<Omit<Option, "assignmentId"> & { assignmentId: string | null }>(`
    select t.id as "relationshipId",coalesce(p.display_name,'מתאמנת') as name,a.id as "assignmentId",pr.name||' · גרסה '||a.program_version as "programName",
      coalesce((select jsonb_agg(jsonb_build_object('key',w->>'key','name',w->>'name') order by n) from jsonb_array_elements(v.workouts) with ordinality x(w,n)),'[]') as workouts
    from coach_trainees t left join profiles p on p.id=t.trainee_id
    left join program_assignments a on a.relationship_id=t.id and a.ended_at is null
    left join programs pr on pr.id=a.program_id
    left join program_versions v on v.program_id=a.program_id and v.version=a.program_version
    where t.active and t.coach_id=$2
      and exists(select 1 from memberships m where m.relationship_id=t.id and m.status='active' and m.tier='group'
        and timezone('Asia/Jerusalem',$3::timestamptz)::date between m.starts_on and m.ends_on)
      and not exists(select 1 from group_session_participants gp where gp.group_session_id=$1 and gp.relationship_id=t.id and gp.removed_at is null)
    order by name,t.id,a.assigned_at desc limit 200`, [id, coachId, group.at]);
  const { rows: [policy] } = await db.query<{ capacity: number | null }>(
    "select (business_settings_v1('booking')#>>'{current,settings,modes,group,capacity}')::int as capacity");
  return { ...group, people, capacity: policy?.capacity ?? null,
    options: members.filter((m): m is Option => m.assignmentId !== null), noProgram: members.filter((m) => !m.assignmentId) };
}

export function GroupPanel({ group, close }: { group: NonNullable<Group>; close: string }) {
  const planned = group.state === "planned", ahead = group.at > new Date();
  const started = group.people.some((x) => !["planned", "cancelled"].includes(x.state));
  const full = group.capacity !== null && group.people.length >= group.capacity;
  return <section className="panel stack" id="group" aria-labelledby="gr-t">
    <div className="panel-title"><h2 id="gr-t"><bdi>{group.label}</bdi></h2><Link className="meta" href={close}>סגירה</Link></div>
    <p>אימון קבוצתי · {formatDate(group.at)} · <bdi className="num">{formatTime(group.at)}</bdi>{!planned && <> · <b>בוטל</b></>}<br />
      <span className="meta">משתתפות: <bdi className="num">{group.people.length}{group.capacity !== null && ` מתוך ${group.capacity}`}</bdi></span></p>
    {group.people.length > 0 && <ul className="cal-people">{group.people.map((x) => <li key={x.id}>
      <span><Link href={`/coach/clients/${x.rel}?tab=training`}><bdi>{x.name}</bdi></Link><span className="meta">{x.workout} · {workoutState(x.state, group.at)}</span></span>
      {recordHref(x.rel, x.id, x.state) ? <Link className="btn btn--sm btn--quiet" href={recordHref(x.rel, x.id, x.state)!}>מה בוצע<span className="sr-only"> · {x.name}</span></Link>
        : planned && x.state === "planned" && <RemoveFromGroup groupId={group.id} calendarId={x.id} name={x.name} />}</li>)}</ul>}
    {planned && ahead && (full ? <p className="banner banner--info"><Icon name="info" />הקבוצה מלאה.</p>
      : group.options.length ? <EnrollGroup groupId={group.id} options={group.options} />
      : <p className="muted">{group.people.length ? "אין עוד מתאמנות עם מסלול קבוצתי פעיל ותוכנית משויכת." : "כדי להוסיף משתתפות צריך מתאמנת עם מסלול קבוצתי פעיל ותוכנית משויכת."}</p>)}
    {planned && ahead && !full && group.noProgram.length > 0 && <p className="meta">בלי תוכנית פעילה, ולכן לא ברשימה: {group.noProgram.slice(0, 5).map((x, i) => <span key={x.relationshipId}>{i > 0 && ", "}<Link href={`/coach/clients/${x.relationshipId}?tab=training`}><bdi>{x.name}</bdi></Link></span>)}{group.noProgram.length > 5 && ` ועוד ${group.noProgram.length - 5}`}.</p>}
    {planned && !started && <GroupActions id={group.id} revision={group.revision} label={group.label} date={localDate(group.at)} time={formatTime(group.at)} participants={group.people.length} />}
  </section>;
}
