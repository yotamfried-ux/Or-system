import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { addDaysIso, dayShort, formatTime, localDate, localRangeToUtc, weekRange } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { ScheduleForm, type Option } from "./schedule-form";
import { PastDays } from "./past-days";
import { AddLink } from "./add-link";
import { ItemActions } from "./item-actions";
import { CreateGroup } from "./group-actions";
import { GroupPanel, loadGroup } from "./group-panel";
import { recordHref, workoutState } from "./state";
import { isUuid } from "@/lib/uuid";
import "./calendar.css";

export const metadata = { title: "לוח שנה" };

type CalendarParams = { w?:string; rel?:string; q?:string; roster?:string; events?:string; group?:string; new?:string; d?:string };
type Item = {
  id:string; relationship_id:string; name:string; workout:string;
  scheduled_at:Date; state:string; revision:number; series:boolean;
};
type GroupItem = { id:string; label:string; at:Date; state:string; people:number };
const pageNumber = (v?:string) => typeof v==="string" && /^[1-9]\d{0,6}$/.test(v) ? Number(v) : 1;

export default async function CoachCalendar({ searchParams }: { searchParams: Promise<CalendarParams> }) {
  const coach = await requireCoach();
  const sp = await searchParams;
  const date = typeof sp.w==="string" && /^[1-9]\d{3}-\d\d-\d\d$/.test(sp.w) ? new Date(sp.w+"T12:00:00Z") : null;
  const group = isUuid(sp.group) ? await asUser(db => loadGroup(db, sp.group!, coach.userId)) : null;
  const week = weekRange(date && Number.isFinite(date.getTime()) && localDate(date)===sp.w ? date : group?.at ?? new Date());
  const today = localDate(new Date());
  const r = localRangeToUtc(week.start, week.end);
  const q = typeof sp.q==="string" ? sp.q.trim().slice(0,100) : "";
  const rel = typeof sp.rel==="string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sp.rel) ? sp.rel : "";
  const roster = pageNumber(sp.roster), events = pageNumber(sp.events);
  const href = (next:CalendarParams) => "/coach/calendar?"+new URLSearchParams({
    w:week.start,q,rel,roster:String(roster),events:String(events),...(sp.new==="1"?{new:"1"}:{}),...next,
  });
  // The form is open when it was asked for. Everything it needs is in the address, so "back" closes it and keeps the week.
  const booking = sp.new==="1" || !!q || !!rel || roster>1;
  const wanted = typeof sp.d==="string" && week.days.includes(sp.d) ? sp.d : today >= week.start && today <= week.end ? today : week.start;
  // Keep ended assignments in calendar history. Limit rows before expanding version JSON.
  const {items,options,groups,noProgram} = await asUser(async db => {
    const cal = await db.query<Item>(`
      with visible as materialized (
        select c.id,c.relationship_id,c.assignment_id,c.workout_key,c.scheduled_at,c.state,c.revision,t.trainee_id,c.series_id
        from calendar_workouts c join coach_trainees t on t.id=c.relationship_id
        where c.scheduled_at >= $1 and c.scheduled_at < $2 and t.coach_id=$3
          and not exists (select 1 from group_session_participants gp where gp.calendar_workout_id=c.id and gp.removed_at is null)
        order by c.scheduled_at,c.id limit 101 offset $4
      )
      select c.id,c.relationship_id,c.scheduled_at,c.state,c.revision::int,
             (c.series_id is not null and exists(select 1 from calendar_workouts s where s.series_id=c.series_id and s.id<>c.id and s.state='planned' and s.scheduled_at>=now())) as series,
             coalesce(p.display_name,'מתאמנת') as name,
             coalesce((select w->>'name' from jsonb_array_elements(v.workouts) w
                       where w->>'key'=c.workout_key limit 1),'אימון '||c.workout_key) as workout
      from visible c left join profiles p on p.id=c.trainee_id
      left join program_assignments a on a.id=c.assignment_id
      left join program_versions v on v.program_id=a.program_id and v.version=a.program_version
      order by c.scheduled_at,c.id`, [r.from,r.to,coach.userId,(events-1)*100]);
    const choices = await db.query<Option>(`
      with visible as materialized (
        select t.id as rel,coalesce(p.display_name,'מתאמנת') as name,a.id,a.program_id,a.program_version,
               (select jsonb_build_object('key',c.workout_key,'time',to_char(c.scheduled_at at time zone 'Asia/Jerusalem','HH24:MI')) from calendar_workouts c
                where c.relationship_id=t.id and c.assignment_id=a.id and c.state<>'cancelled' order by c.scheduled_at desc,c.id desc limit 1) as last,
               t.id=$2::uuid as preferred, a.assigned_at
        from program_assignments a join coach_trainees t on t.id=a.relationship_id
        left join profiles p on p.id=t.trainee_id
        where a.ended_at is null and t.active and t.coach_id=$1
          and ($3='' or strpos(lower(p.display_name),lower($3))>0)
        order by preferred desc,name,t.id,a.assigned_at desc,a.id limit 26 offset $4
      )
      select s.rel as "relationshipId",s.name,s.id as "assignmentId",p.name||' · גרסה '||s.program_version as "programName",s.last,
             coalesce((select jsonb_agg(jsonb_build_object('key',w->>'key','name',w->>'name') order by n)
                       from jsonb_array_elements(v.workouts) with ordinality t(w,n)),'[]') as workouts
      from visible s join programs p on p.id=s.program_id
      join program_versions v on v.program_id=s.program_id and v.version=s.program_version
      order by s.preferred desc,s.name,s.rel,s.assigned_at desc,s.id`,[coach.userId,rel||null,q,(roster-1)*25]);
    const sessions = await db.query<GroupItem>(`
      select g.id,g.label,g.scheduled_at as at,g.state,
        (select count(*)::int from group_session_participants gp where gp.group_session_id=g.id and gp.removed_at is null) as people
      from group_sessions g where g.coach_id=$1 and g.scheduled_at>=$2 and g.scheduled_at<$3 order by g.scheduled_at,g.id limit 200`,[coach.userId,r.from,r.to]);
    // Why a trainee is missing from the list above.
    const without = await db.query<{id:string;name:string;total:number}>(`
      select t.id,coalesce(p.display_name,'מתאמנת') as name,count(*) over()::int as total from coach_trainees t left join profiles p on p.id=t.trainee_id
      where t.active and t.coach_id=$1 and ($2='' or strpos(lower(p.display_name),lower($2))>0)
        and not exists(select 1 from program_assignments a where a.relationship_id=t.id and a.ended_at is null)
      order by (t.id=$3::uuid) desc nulls last,name,t.id limit 5`,[coach.userId,q,rel||null]);
    return {items:cal.rows,options:choices.rows,groups:sessions.rows,noProgram:without.rows};
  });
  const paged = events>1 || items.length>100;
  const fmtRange = `${Number(week.start.slice(8))}.${Number(week.start.slice(5, 7))}–${Number(week.end.slice(8))}.${Number(week.end.slice(5, 7))}`;
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><h1>לוח שנה</h1><p>שבוע <bdi className="num">{fmtRange}</bdi></p></div>
        <nav className="row" aria-label="ניווט בין שבועות">
          <Link className="btn btn--quiet" href={href({w:addDaysIso(week.start,-7), events:"1"})} aria-label="השבוע הקודם"><Icon name="back" />הקודם</Link>
          <Link className="btn btn--quiet" href={href({w:today,events:"1"})}>השבוע</Link>
          <Link className="btn btn--quiet" href={href({w:addDaysIso(week.start,7), events:"1"})} aria-label="השבוע הבא">הבא<Icon name="arrow" /></Link>
        </nav>
        <div className="cal-start">{!booking&&<Link className="btn btn--primary" href={href({new:"1"})+"#new"}><Icon name="calendar"/>שיבוץ אימון</Link>}<CreateGroup key={wanted} defaultDate={wanted} /></div>
      </header>

      {group&&<GroupPanel group={group} close={href({})}/>}
      {isUuid(sp.group)&&!group&&<p className="banner banner--info" role="status"><Icon name="info"/>האימון הקבוצתי לא נמצא.</p>}
      {booking&&<section className="panel" aria-labelledby="sc-t" id="new">
        <div className="panel-title"><h2 id="sc-t">שיבוץ אימון</h2><Link className="meta" href={href({q:"",rel:"",roster:"1",new:""})}>סגירה</Link></div>
        <form role="search" className="row" style={{flexWrap:"wrap",marginBottom:12}} key={q} action="/coach/calendar">
          <input type="hidden" name="w" value={week.start}/>
          <input type="hidden" name="new" value="1"/>
          {sp.d&&<input type="hidden" name="d" value={wanted}/>}
          <input type="hidden" name="events" value={events}/>
          <label htmlFor="sc-search">חיפוש מתאמנת לשיבוץ</label>
          <input className="input" style={{maxWidth:320,minWidth:0}} type="search" name="q" defaultValue={q} maxLength={100} id="sc-search"/>
          <button className="btn btn--quiet">חיפוש</button>
          {q&&<Link href={href({q:"",roster:"1",rel:"",new:"1"})}>ניקוי חיפוש</Link>}
        </form>
        {(roster>1||options.length>25)&&<nav className="row" aria-label="עמודי שיבוץ">
          {roster>1&&<Link href={href({roster:String(roster-1),new:"1"})}>הקודם</Link>}
          <span>עמוד {roster}</span>
          {options.length>25&&<Link href={href({roster:String(roster+1),new:"1"})}>הבא</Link>}
        </nav>}
        {!options.length&&(q||roster>1) ? <p>לא נמצאו שיוכים בעמוד זה.</p> :
        <ScheduleForm key={JSON.stringify([wanted,q,roster,rel])} options={options.slice(0,25)} defaultRel={roster===1 ? rel : undefined} defaultDate={wanted} />}
        {noProgram.length>0&&<p className="meta" style={{marginTop:12}}>בלי תוכנית פעילה, ולכן לא ברשימה: {noProgram.map((x,i)=><span key={x.id}>{i>0&&", "}<Link href={`/coach/clients/${x.id}?tab=training`}><bdi>{x.name}</bdi></Link></span>)}{noProgram[0].total>noProgram.length&&` ועוד ${noProgram[0].total-noProgram.length}`}. משייכים תוכנית מכרטיס המתאמנת.</p>}
      </section>}

      {paged&&<nav className="row" style={{flexWrap:"wrap"}} aria-label="עמודי אימונים">
        {events>1&&<Link href={href({events:String(events-1)})}>הקודם</Link>}
        <span>אימוני השבוע · עמוד {events} · עד 100 אימונים בעמוד</span>
        {items.length>100&&<Link href={href({events:String(events+1)})}>הבא</Link>}
      </nav>}
      {/* On a phone the list starts today. The days that passed wait behind one press, and a computer shows all seven. */}
      {today>week.start&&today<=week.end&&<PastDays n={week.days.filter(d=>d<today).length}/>}
      <ol className="cal-week" aria-label="ימי השבוע">
        {week.days.map((d) => {
          const day = items.slice(0,100).filter((x) => localDate(x.scheduled_at) === d);
          const shared = groups.filter((x) => localDate(x.at) === d);
          const when = (x: Item | GroupItem) => +("people" in x ? x.at : x.scheduled_at);
          const entries = [...shared, ...day].sort((a, b) => when(a) - when(b));
          return (
            <li key={d} className={`cal-day ${d === today ? "is-today" : d<today&&today<=week.end ? "is-past" : ""}`} aria-current={d === today ? "date" : undefined}>
              <h3 className="cal-day__h">{dayShort(d)} <span className="num">{Number(d.slice(8))}.{Number(d.slice(5, 7))}</span>{d>=today&&<AddLink aria-label={`שיבוץ ב${dayShort(d)} ${Number(d.slice(8))}.${Number(d.slice(5,7))}`} href={href({new:"1",d})+"#new"}><Icon name="plus" size={18}/></AddLink>}</h3>
              {entries.length === 0 ? <p className="meta">{paged?"אין אימונים בעמוד זה":"אין אימונים"}</p> : (
                <ul className="cal-items">
                  {entries.map((x) => "people" in x ? <li key={x.id} className={`cal-item is-group is-${x.state}`}>
                    <time className="num" dateTime={x.at.toISOString()}>{formatTime(x.at)}</time>
                    <div><Link href={href({group:x.id})+"#group"}><bdi>{x.label}</bdi></Link><span className="meta">אימון קבוצתי · {x.state==="cancelled"?"בוטל":x.people===0?"עוד אין משתתפות":x.people===1?"משתתפת אחת":`${x.people} משתתפות`}</span></div>
                  </li> : (
                    <li key={x.id} className={`cal-item is-${x.state}`}>
                      <time className="num" dateTime={x.scheduled_at.toISOString()}>{formatTime(x.scheduled_at)}</time>
                      <div><Link href={`/coach/clients/${x.relationship_id}?tab=training`}><bdi>{x.name}</bdi></Link><span className="meta">{x.workout} · {workoutState(x.state, x.scheduled_at)}</span></div>
                      {recordHref(x.relationship_id,x.id,x.state) && <Link className="btn btn--sm btn--quiet" href={recordHref(x.relationship_id,x.id,x.state)!}>מה בוצע<span className="sr-only"> · {x.name}</span></Link>}
                      {x.state === "planned" && <ItemActions series={x.series} id={x.id} revision={x.revision} label={`${x.name} · ${x.workout}`} date={localDate(x.scheduled_at)} time={formatTime(x.scheduled_at)} />}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
