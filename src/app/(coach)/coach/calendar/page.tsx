import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { coachClients } from "@/lib/coach";
import { supabaseServer } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { addDaysIso, dayShort, formatTime, localDate, localRangeToUtc, weekRange } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { ScheduleForm, type Option } from "./schedule-form";
import { ItemActions } from "./item-actions";
import "./calendar.css";

export const metadata = { title: "לוח שנה" };
const stateLabel: Record<string, string> = { planned: "מתוכנן", in_progress: "בביצוע", completed: "בוצע", partial: "חלקי", missed: "לא בוצע", cancelled: "בוטל" };

export default async function CoachCalendar({ searchParams }: { searchParams: Promise<{ w?: string; new?: string; rel?: string }> }) {
  await requireCoach();
  const sp = await searchParams;
  const anchor = sp.w && /^\d{4}-\d{2}-\d{2}$/.test(sp.w) ? new Date(sp.w + "T12:00:00Z") : new Date();
  const week = weekRange(anchor); const today = localDate(new Date());
  const r = localRangeToUtc(week.start, week.end);
  const supabase = await supabaseServer();
  const clients = await coachClients();
  const [cal, assigns] = await Promise.all([
    supabase.from("calendar_workouts").select("id, relationship_id, assignment_id, workout_key, scheduled_at, state, revision").gte("scheduled_at", r.from).lt("scheduled_at", r.to).order("scheduled_at"),
    supabase.from("program_assignments").select("id, relationship_id, program_id, program_version").is("ended_at", null),
  ]);
  const a = must(assigns, true) ?? [];
  const progIds = [...new Set(a.map((x) => x.program_id))];
  const [{ data: programs }, versions] = await Promise.all([
    progIds.length ? supabase.from("programs").select("id, name").in("id", progIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    Promise.all(a.map(async (x) => ({ id: x.id, w: ((must(await supabase.from("program_versions").select("workouts").eq("program_id", x.program_id).eq("version", x.program_version).maybeSingle(), true))?.workouts ?? []) as { key: string; name: string }[] }))),
  ]);
  const name = new Map(clients.map((c) => [c.relationshipId, c.name]));
  const options: Option[] = a.filter((x) => clients.find((c) => c.relationshipId === x.relationship_id)?.active).map((x) => ({ relationshipId: x.relationship_id, name: name.get(x.relationship_id) ?? "מתאמנת", assignmentId: x.id, programName: programs?.find((p) => p.id === x.program_id)?.name ?? "תוכנית", workouts: (versions.find((v) => v.id === x.id)?.w ?? []).map((w) => ({ key: w.key, name: w.name })) }));
  const wName = (assignmentId: string, key: string) => versions.find((v) => v.id === assignmentId)?.w.find((w) => w.key === key)?.name ?? `אימון ${key}`;
  const items = must(cal, true) ?? [];
  const fmtRange = `${Number(week.start.slice(8))}.${Number(week.start.slice(5, 7))}–${Number(week.end.slice(8))}.${Number(week.end.slice(5, 7))}`;
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><h1>לוח שנה</h1><p>שבוע <bdi className="num">{fmtRange}</bdi></p></div>
        <nav className="row" aria-label="ניווט בין שבועות">
          <Link className="btn btn--quiet" href={`/coach/calendar?w=${addDaysIso(week.start, -7)}`} aria-label="השבוע הקודם"><Icon name="back" />הקודם</Link>
          <Link className="btn btn--quiet" href="/coach/calendar">השבוע</Link>
          <Link className="btn btn--quiet" href={`/coach/calendar?w=${addDaysIso(week.start, 7)}`} aria-label="השבוע הבא">הבא<Icon name="arrow" /></Link>
        </nav>
      </header>

      <section className="panel" aria-labelledby="sc-t" id="new">
        <div className="panel-title"><h2 id="sc-t">שיבוץ אימון</h2></div>
        <ScheduleForm options={options} defaultRel={sp.rel} defaultDate={today >= week.start && today <= week.end ? today : week.start} />
      </section>

      <ol className="cal-week" aria-label="ימי השבוע">
        {week.days.map((d) => {
          const day = items.filter((x) => localDate(x.scheduled_at) === d);
          return (
            <li key={d} className={`cal-day ${d === today ? "is-today" : ""}`} aria-current={d === today ? "date" : undefined}>
              <h3 className="cal-day__h">{dayShort(d)} <span className="num">{Number(d.slice(8))}.{Number(d.slice(5, 7))}</span></h3>
              {day.length === 0 ? <p className="meta">אין אימונים</p> : (
                <ul className="cal-items">
                  {day.map((x) => (
                    <li key={x.id} className={`cal-item is-${x.state}`}>
                      <time className="num" dateTime={x.scheduled_at}>{formatTime(x.scheduled_at)}</time>
                      <div><Link href={`/coach/clients/${x.relationship_id}?tab=training`}><bdi>{name.get(x.relationship_id) ?? "מתאמנת"}</bdi></Link><span className="meta">{wName(x.assignment_id, x.workout_key)} · {stateLabel[x.state] ?? x.state}</span></div>
                      {x.state === "planned" && <ItemActions id={x.id} revision={x.revision} label={`${name.get(x.relationship_id) ?? ""} · ${wName(x.assignment_id, x.workout_key)}`} date={localDate(x.scheduled_at)} time={formatTime(x.scheduled_at)} />}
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
