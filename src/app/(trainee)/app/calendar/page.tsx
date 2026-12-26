import Link from "next/link";
import { requireService } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { formatDate, formatTime, localDate, localMidnightUtc, workoutTime } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import "./calendar.css";
import { ItemActions } from "./item-actions";

export const metadata = { title: "לוח שנה" };
const stateLabel: Record<string, string> = { planned: "מתוכנן", in_progress: "בביצוע", completed: "בוצע", partial: "חלקי", missed: "לא בוצע", cancelled: "בוטל" };
/** A workout without a program is recorded by Or, so until she does nothing is said about it. */
const openState = (r: Row, past: boolean) => r.state !== "planned" ? stateLabel[r.state] ?? r.state : r.missed ? "לא התקיים" : past ? "" : stateLabel.planned;
const size = 25;
type Row = { id: string; scheduled_at: Date; state: string; revision: number; label: string; grouped: boolean; kind: "coach" | "self"; has_time: boolean; open: boolean; missed: boolean; move: "waiting" | "declined" | null; asked: Date | null };
type Params = { upcoming?: string; history?: string };
const pageNumber = (v?: string) => typeof v === "string" && /^[1-9]\d{0,6}$/.test(v) ? Number(v) : 1;

export default async function TraineeCalendar({ searchParams }: { searchParams: Promise<Params> }) {
  const s = await requireService();
  if (!s.relationshipId) return <div className="panel empty"><h3>החשבון עוד לא מחובר לאור</h3></div>;
  const params = await searchParams;
  const pages = { upcoming: pageNumber(params.upcoming), history: pageNumber(params.history) };
  const today = localDate(new Date());
  const start = localMidnightUtc(today);
  const sections = await asUser(async db => {
    // Completed workouts belong to history even if finished before their scheduled slot.
    // Keep the version pinned by the assignment, including after that assignment ends.
    async function read(key: keyof Params) {
      const future = key === "upcoming";
      const order = future ? "asc" : "desc";
      return (await db.query<Row>(`
        with visible as materialized (
          select id, scheduled_at, assignment_id, workout_key, state, revision, kind, has_time, missed_at, move_state, move_from
          from calendar_workouts where relationship_id=$1 and
            ${future ? "scheduled_at >= $2 and state not in ('completed','partial')" :
                        "(scheduled_at < $2 or state in ('completed','partial'))"}
          order by scheduled_at ${order}, id ${order} limit $3 offset $4
        )
        select c.id, c.scheduled_at, c.state, c.revision::int, c.kind, c.has_time, c.assignment_id is null as open, c.missed_at is not null as missed, c.move_from as asked,
          case when c.state='planned' and c.scheduled_at>now() then c.move_state end as move,
          coalesce((select w->>'name' from jsonb_array_elements(v.workouts) w
                    where w->>'key'=c.workout_key limit 1),'אימון '||c.workout_key,'אימון עם אור') as label,
          exists(select from group_session_participants g where g.calendar_workout_id=c.id and g.removed_at is null) as grouped
        from visible c left join program_assignments a on a.id=c.assignment_id
        left join program_versions v on v.program_id=a.program_id and v.version=a.program_version
        order by c.scheduled_at ${order}, c.id ${order}`,
        [s.relationshipId, start, size + 1, (pages[key] - 1) * size])).rows;
    }
    return { upcoming: await read("upcoming"), history: await read("history") };
  });

  function item(r: Row) {
    const date = localDate(r.scheduled_at);
    const finished = r.state === "completed" || r.state === "partial";
    return (
      <li key={r.id} className="tc-row">
        <p className="tc-row__when"><b>{formatDate(r.scheduled_at, { weekday: "long" })},</b> <span className="num">{formatDate(r.scheduled_at, { day: "numeric", month: "numeric", year: "numeric" })}</span> <span className="num tc-row__time">{r.has_time ? <>בשעה {formatTime(r.scheduled_at)}</> : "בלי שעה"}</span></p>
        <div className="tc-row__what"><b>{r.label}</b>
          <span className="meta">{[r.open ? openState(r, date < today) : r.state === "planned" && date < today ? stateLabel.missed : stateLabel[r.state] ?? r.state, r.grouped ? "מפגש קבוצתי" : r.kind === "self" ? "אימון עצמאי" : r.open ? "" : "עם אור"].filter(Boolean).join(", ")}</span>
          {r.move === "waiting" && <span className="tc-row__wait"><Icon name="clock" size={16} />ממתין לאישור של אור</span>}
          {r.move === "declined" && r.asked && <span className="meta">אור לא אישרה את המעבר ל{formatDate(r.asked, { weekday: "long", day: "numeric", month: "numeric" })}, {formatTime(r.asked)}. האימון נשאר במועד הזה.</span>}
          {r.grouped && r.state === "planned" && date >= today && <span className="meta">את המועד קובעת אור</span>}</div>
        <div className="row tc-row__acts">
          {!r.open && (finished || r.state === "in_progress" || (r.state === "planned" && date === today)) &&
            <Link className="btn btn--sm btn--quiet" prefetch={false} href={`/app/workout/${r.id}`}>
              {finished ? "לסיכום" : "לאימון"}<span className="sr-only"> {r.label} {formatDate(r.scheduled_at)} {workoutTime(r.scheduled_at)}</span>
            </Link>}
          {r.state === "planned" && date >= today && !r.grouped &&
            <ItemActions key={r.revision} id={r.id} revision={r.revision} label={r.label} date={date} time={r.has_time ? formatTime(r.scheduled_at) : ""} withOr={r.kind === "coach"} />}
        </div>
      </li>
    );
  }
  function section(key: keyof Params, heading: string, empty: string) {
    const rows = sections[key], page = pages[key];
    const href = (n: number) => `/app/calendar?upcoming=${key === "upcoming" ? n : pages.upcoming}&history=${key === "history" ? n : pages.history}#${key}`;
    return <section className="panel stack" aria-labelledby={key}>
      <div className="panel-title"><h2 id={key}>{heading}</h2></div>
      {rows.length ? <ul className="tc-list">{rows.slice(0, size).map(item)}</ul> :
        <p className="muted">{page > 1 ? "אין אימונים בעמוד זה." : empty}</p>}
      {(page > 1 || rows.length > size) && <nav className="row" aria-label={heading}>
        {page > 1 && <Link href={href(page - 1)}>לעמוד הקודם</Link>}
        <span>עמוד {page}</span>
        {rows.length > size && <Link href={href(page + 1)}>לעמוד הבא</Link>}
      </nav>}
    </section>;
  }
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 860, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><h1>לוח שנה</h1></header>
      {section("upcoming", "בהמשך", "אין אימונים משובצים.")}
      {section("history", "היסטוריית אימונים", "עדיין אין אימונים בהיסטוריה.")}
    </div>
  );
}
