import Link from "next/link";
import type { PoolClient } from "pg";
import { holidays, rangeText, runs } from "@/lib/booking-rules";
import { addDaysIso, formatDate, formatTime, localDate } from "@/lib/dates";
import { asUser } from "@/server/trainee";
import { CloseDays, DaysRow } from "./booking-forms";
import { bookingNow } from "./booking-now";
import { See } from "./booking-see";

const ahead = (dates: string[] | undefined) => runs((dates ?? []).filter((d) => d >= localDate(new Date())));
export async function closedNow(db: PoolClient) {
  const [next] = ahead((await bookingNow(db)).settings.exception_dates);
  return next ? `הסגירה הבאה: ${rangeText(next.from, next.to)}` : "אין ימים סגורים קרובים";
}

type Booked = { id: string; name: string; at: Date; day: string };
/** Workouts with the coach that stand on closed days. Nothing is cancelled by itself. */
const booked = async (db: PoolClient) => (await db.query<Booked>(`
  select * from (
    select c.id,p.display_name as name,c.scheduled_at as at,to_char(c.scheduled_at at time zone 'Asia/Jerusalem','YYYY-MM-DD') as day
      from calendar_workouts c join coach_trainees t on t.id=c.relationship_id join profiles p on p.id=t.trainee_id
      where t.coach_id=auth.uid() and c.kind='coach' and c.state='planned' and c.scheduled_at>=now()
        and not exists(select 1 from group_session_participants g where g.calendar_workout_id=c.id and g.removed_at is null)
    union all select g.id,g.label,g.scheduled_at,to_char(g.scheduled_at at time zone 'Asia/Jerusalem','YYYY-MM-DD') from group_sessions g
      where g.coach_id=auth.uid() and g.state='planned' and g.scheduled_at>=now()) x
  where x.day in (select d::text from business_settings_v1('booking') s,jsonb_array_elements_text(s#>'{current,settings,exception_dates}') d)
  order by at,id limit 51`)).rows;

export async function ClosedSection() {
  const { now, rows } = await asUser(async (db) => ({ now: await bookingNow(db), rows: await booked(db) }));
  const today = localDate(new Date()), closed = new Set(now.settings.exception_dates), list = ahead(now.settings.exception_dates);
  return <>
    <section className="panel stack" aria-labelledby="cd-t"><h2 id="cd-t">ימים סגורים</h2>
      {list.length ? <ul className="bs-list">{list.map((r) => <DaysRow key={r.from + r.to} current={now.id} text={rangeText(r.from, r.to)} from={r.from} to={r.to} closed />)}</ul> : <p className="muted">אין ימים סגורים קרובים.</p>}
      <CloseDays current={now.id} today={today} />
      {rows.length > 0 && <div className="banner banner--warn"><div className="stack-sm"><b>בימים הסגורים יש כבר אימונים איתך. הם לא בוטלו, וההחלטה שלך:</b>
        <ul>{rows.slice(0, 50).map((w) => <li key={w.id}><Link href={`/coach/calendar?view=day&w=${w.day}`}><bdi>{w.name}</bdi>, {formatDate(w.at)}, <bdi className="num">{formatTime(w.at)}</bdi></Link></li>)}</ul>{rows.length > 50 && <span>מוצגים 50 הראשונים.</span>}</div></div>}
      <See lines={list.length ? [`אי אפשר להעביר אימון פרונטלי לימים האלה: ${list.slice(0, 3).map((r) => rangeText(r.from, r.to)).join("; ")}${list.length > 3 ? " ועוד" : ""}.`, "אימון אונליין אפשר לעשות גם ביום סגור."] : ["אפשר להעביר אימון פרונטלי לכל יום."]} />
      <p className="hint">יום סגור חל מיד על כולן. את יכולה לקבוע אימון גם ביום סגור.</p>
    </section>
    <section className="panel stack" aria-labelledby="hd-t"><h2 id="hd-t">חגים בשנה הקרובה</h2>
      <p className="muted">חג נשאר יום עבודה עד שסוגרים אותו. ערב חג סוגרים לפי תאריך, למעלה.</p>
      <ul className="bs-list">{holidays(today).map((h) => { const days = Array.from({ length: 1 + Math.round((Date.parse(h.to) - Date.parse(h.from)) / 864e5) }, (_, i) => addDaysIso(h.from, i));
        return <DaysRow key={h.from} current={now.id} title={h.name} text={rangeText(h.from, h.to)} from={h.from} to={h.to} closed={days.every((d) => closed.has(d))} />; })}</ul>
    </section>
  </>;
}
