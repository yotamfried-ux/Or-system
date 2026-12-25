import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { addDaysIso, localDate, weekRange } from "@/lib/dates";
import { monthDays } from "@/lib/calendar";
import { isUuid } from "@/lib/uuid";
import { Icon } from "@/components/ui/icons";
import { loadEntries, loadGroup, loadNames, loadRules } from "./data";
import { Board, type Open, type View } from "./board";
import "./calendar.css";

export const metadata = { title: "לוח שנה" };

// w: a day inside the range. new, d, rel: the booking panel with what is known already. group: the panel of a group.
type Params = { w?: string; view?: string; new?: string; d?: string; rel?: string; group?: string };
const isDay = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d{3}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && addDaysIso(v, 0) === v;

export default async function CoachCalendar({ searchParams }: { searchParams: Promise<Params> }) {
  const coach = await requireCoach(), sp = await searchParams;
  const view = sp.view === "day" || sp.view === "week" || sp.view === "month" ? sp.view as View : null;
  const today = localDate(new Date());
  const data = await asUser(async (db) => {
    const group = isUuid(sp.group) ? await loadGroup(db, sp.group, coach.userId) : null;
    const day = isDay(sp.w) ? sp.w : isDay(sp.d) ? sp.d : group ? localDate(group.at) : today;
    const days = view === "month" ? monthDays(day) : weekRange(new Date(day + "T12:00:00Z")).days;
    const [rules, items, names] = [await loadRules(db), await loadEntries(db, coach.userId, days[0], days[days.length - 1]), await loadNames(db, coach.userId)];
    return { group, day, days, rules, items, names };
  });
  const open: Open = data.group ? { type: "group", id: data.group.id }
    : sp.new === "1" || isUuid(sp.rel) ? { type: "new", day: isDay(sp.d) ? sp.d : data.days.includes(today) ? today : data.day, rel: isUuid(sp.rel) ? sp.rel : undefined } : null;
  return (
    <>
      {isUuid(sp.group) && !data.group && <p className="banner banner--info" role="status" style={{ marginBottom: 16 }}><Icon name="info" />האימון הקבוצתי לא נמצא.</p>}
      <Board view={view} day={data.day} days={data.days} today={today} entries={data.items.entries} more={data.items.more} names={data.names} rules={data.rules} open={open} />
    </>
  );
}
