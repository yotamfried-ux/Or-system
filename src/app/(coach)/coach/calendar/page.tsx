import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { addDaysIso, dayShort, formatTime, localDate, localRangeToUtc, weekRange } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { ScheduleForm, type Option } from "./schedule-form";
import { ItemActions } from "./item-actions";
import "./calendar.css";

export const metadata = { title: "לוח שנה" };
const stateLabel: Record<string, string> = { planned: "מתוכנן", in_progress: "בביצוע", completed: "בוצע", partial: "חלקי", missed: "לא בוצע", cancelled: "בוטל" };

type CalendarParams = { w?:string; rel?:string; q?:string; roster?:string; events?:string };
type Item = {
  id:string; relationship_id:string; name:string; workout:string;
  scheduled_at:Date; state:string; revision:number;
};
const pageNumber = (v?:string) => typeof v==="string" && /^[1-9]\d{0,6}$/.test(v) ? Number(v) : 1;

export default async function CoachCalendar({ searchParams }: { searchParams: Promise<CalendarParams> }) {
  const coach = await requireCoach();
  const sp = await searchParams;
  const date = typeof sp.w==="string" && /^[1-9]\d{3}-\d\d-\d\d$/.test(sp.w) ? new Date(sp.w+"T12:00:00Z") : null;
  const week = weekRange(date && Number.isFinite(date.getTime()) && localDate(date)===sp.w ? date : new Date());
  const today = localDate(new Date());
  const r = localRangeToUtc(week.start, week.end);
  const q = typeof sp.q==="string" ? sp.q.trim().slice(0,100) : "";
  const rel = typeof sp.rel==="string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sp.rel) ? sp.rel : "";
  const roster = pageNumber(sp.roster), events = pageNumber(sp.events);
  const href = (next:CalendarParams) => "/coach/calendar?"+new URLSearchParams({
    w:week.start,q,rel,roster:String(roster),events:String(events),...next,
  });
  // Keep ended assignments in calendar history. Limit rows before expanding version JSON.
  const {items,options} = await asUser(async db => {
    const cal = await db.query<Item>(`
      with visible as materialized (
        select c.id,c.relationship_id,c.assignment_id,c.workout_key,c.scheduled_at,c.state,c.revision,t.trainee_id
        from calendar_workouts c join coach_trainees t on t.id=c.relationship_id
        where c.scheduled_at >= $1 and c.scheduled_at < $2 and t.coach_id=$3
        order by c.scheduled_at,c.id limit 101 offset $4
      )
      select c.id,c.relationship_id,c.scheduled_at,c.state,c.revision::int,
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
               t.id=$2::uuid as preferred, a.assigned_at
        from program_assignments a join coach_trainees t on t.id=a.relationship_id
        left join profiles p on p.id=t.trainee_id
        where a.ended_at is null and t.active and t.coach_id=$1
          and ($3='' or strpos(lower(p.display_name),lower($3))>0)
        order by preferred desc,name,t.id,a.assigned_at desc,a.id limit 26 offset $4
      )
      select s.rel as "relationshipId",s.name,s.id as "assignmentId",p.name||' · גרסה '||s.program_version as "programName",
             coalesce((select jsonb_agg(jsonb_build_object('key',w->>'key','name',w->>'name') order by n)
                       from jsonb_array_elements(v.workouts) with ordinality t(w,n)),'[]') as workouts
      from visible s join programs p on p.id=s.program_id
      join program_versions v on v.program_id=s.program_id and v.version=s.program_version
      order by s.preferred desc,s.name,s.rel,s.assigned_at desc,s.id`,[coach.userId,rel||null,q,(roster-1)*25]);
    return {items:cal.rows,options:choices.rows};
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
      </header>

      <section className="panel" aria-labelledby="sc-t" id="new">
        <div className="panel-title"><h2 id="sc-t">שיבוץ אימון</h2></div>
        <form role="search" className="row" style={{flexWrap:"wrap",marginBottom:12}} key={q} action="/coach/calendar">
          <input type="hidden" name="w" value={week.start}/>
          <input type="hidden" name="events" value={events}/>
          <label htmlFor="sc-search">חיפוש מתאמנת לשיבוץ</label>
          <input className="input" style={{maxWidth:320,minWidth:0}} type="search" name="q" defaultValue={q} maxLength={100} id="sc-search"/>
          <button className="btn btn--quiet">חיפוש</button>
          {q&&<Link href={href({q:"",roster:"1",rel:""})}>ניקוי חיפוש</Link>}
        </form>
        {(roster>1||options.length>25)&&<nav className="row" aria-label="עמודי שיבוץ">
          {roster>1&&<Link href={href({roster:String(roster-1)})}>הקודם</Link>}
          <span>עמוד {roster}</span>
          {options.length>25&&<Link href={href({roster:String(roster+1)})}>הבא</Link>}
        </nav>}
        {!options.length&&(q||roster>1) ? <p>לא נמצאו שיוכים בעמוד זה.</p> :
        <ScheduleForm key={JSON.stringify([week.start,q,roster,rel])} options={options.slice(0,25)} defaultRel={roster===1 ? rel : undefined} defaultDate={today >= week.start && today <= week.end ? today : week.start} />}
      </section>

      {paged&&<nav className="row" style={{flexWrap:"wrap"}} aria-label="עמודי אימונים">
        {events>1&&<Link href={href({events:String(events-1)})}>הקודם</Link>}
        <span>אימוני השבוע · עמוד {events} · עד 100 אימונים בעמוד</span>
        {items.length>100&&<Link href={href({events:String(events+1)})}>הבא</Link>}
      </nav>}
      <ol className="cal-week" aria-label="ימי השבוע">
        {week.days.map((d) => {
          const day = items.slice(0,100).filter((x) => localDate(x.scheduled_at) === d);
          return (
            <li key={d} className={`cal-day ${d === today ? "is-today" : ""}`} aria-current={d === today ? "date" : undefined}>
              <h3 className="cal-day__h">{dayShort(d)} <span className="num">{Number(d.slice(8))}.{Number(d.slice(5, 7))}</span></h3>
              {day.length === 0 ? <p className="meta">{paged?"אין אימונים בעמוד זה":"אין אימונים"}</p> : (
                <ul className="cal-items">
                  {day.map((x) => (
                    <li key={x.id} className={`cal-item is-${x.state}`}>
                      <time className="num" dateTime={x.scheduled_at.toISOString()}>{formatTime(x.scheduled_at)}</time>
                      <div><Link href={`/coach/clients/${x.relationship_id}?tab=training`}><bdi>{x.name}</bdi></Link><span className="meta">{x.workout} · {stateLabel[x.state] ?? x.state}</span></div>
                      {x.state === "planned" && <ItemActions id={x.id} revision={x.revision} label={`${x.name} · ${x.workout}`} date={localDate(x.scheduled_at)} time={formatTime(x.scheduled_at)} />}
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
