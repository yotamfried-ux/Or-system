import Link from "next/link";
import { requireTrainee } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { addDaysIso, formatDate, formatTime, localDate, localMidnightUtc } from "@/lib/dates";
import { ItemActions } from "./item-actions";

export const metadata = { title: "לוח שנה" };
const stateLabel: Record<string, string> = { planned: "מתוכנן", in_progress: "בביצוע", completed: "בוצע", partial: "חלקי", missed: "לא בוצע", cancelled: "בוטל" };

export default async function TraineeCalendar() {
  const s = await requireTrainee();
  if (!s.relationshipId) return <div className="panel empty"><h3>החשבון עוד לא מחובר לאור</h3></div>;
  const supabase = await supabaseServer();
  const today = localDate(new Date());
  const from = localMidnightUtc(addDaysIso(today, -7)).toISOString(), to = localMidnightUtc(addDaysIso(today, 29)).toISOString();
  const rows = must(await supabase.from("calendar_workouts").select("id, scheduled_at, state, workout_key, assignment_id, revision").eq("relationship_id", s.relationshipId).gte("scheduled_at", from).lt("scheduled_at", to).order("scheduled_at"), true) ?? [];
  const aIds = [...new Set(rows.map((r) => r.assignment_id))];
  const names = new Map<string, string>();
  for (const id of aIds) {
    const a = must(await supabase.from("program_assignments").select("program_id, program_version").eq("id", id).maybeSingle(), true);
    const v = a ? must(await supabase.from("program_versions").select("workouts").eq("program_id", a.program_id).eq("version", a.program_version).maybeSingle(), true) : null;
    for (const w of ((v?.workouts ?? []) as { key: string; name: string }[])) names.set(`${id}:${w.key}`, w.name);
  }
  const upcoming = rows.filter((r) => localDate(r.scheduled_at) >= today), past = rows.filter((r) => localDate(r.scheduled_at) < today).reverse();
  const item = (r: (typeof rows)[number], actions: boolean) => {
    const label = names.get(`${r.assignment_id}:${r.workout_key}`) ?? `אימון ${r.workout_key}`;
    return (
      <li key={r.id} className="th-later__row">
        <span className="th-later__day"><b>{formatDate(r.scheduled_at, { weekday: "long" })}</b><span className="num">{formatDate(r.scheduled_at, { day: "numeric", month: "numeric", year: "numeric" })} · {formatTime(r.scheduled_at)}</span></span>
        <span className="th-later__what">{label}<span className="meta"> · {stateLabel[r.state] ?? r.state}</span></span>
        {actions && r.state === "planned" ? <ItemActions id={r.id} revision={r.revision} label={label} date={localDate(r.scheduled_at)} time={formatTime(r.scheduled_at)} />
          : r.state === "in_progress" || (r.state === "planned" && localDate(r.scheduled_at) === today) ? <Link className="btn btn--sm btn--quiet" href={`/app/workout/${r.id}`}>לאימון</Link> : <span />}
      </li>
    );
  };
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 860, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><h1>לוח שנה</h1><p>האימונים שאור שיבצה לך לארבעת השבועות הקרובים.</p></div></header>
      <section className="panel" aria-labelledby="up-t"><div className="panel-title"><h2 id="up-t">בהמשך</h2></div>
        {upcoming.length === 0 ? <p className="muted">אין אימונים משובצים.</p> : <ul className="th-later">{upcoming.map((r) => item(r, true))}</ul>}</section>
      <section className="panel" aria-labelledby="ps-t"><div className="panel-title"><h2 id="ps-t">השבוע שעבר</h2></div>
        {past.length === 0 ? <p className="muted">אין אימונים בשבוע האחרון.</p> : <ul className="th-later">{past.map((r) => item(r, false))}</ul>}</section>
    </div>
  );
}
