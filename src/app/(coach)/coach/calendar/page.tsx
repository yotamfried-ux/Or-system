import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { addDaysIso, localDate, weekRange } from "@/lib/dates";
import { monthDays } from "@/lib/calendar";
import { isUuid } from "@/lib/uuid";
import { Icon } from "@/components/ui/icons";
import { loadEntries, loadGroup, loadNames, loadRules } from "./data";
import { Board, type Open, type View } from "./board";
import "./calendar.css";

export const metadata = { title: "יומן" };

// w: a day inside the range. new, d, rel: the booking panel with what is known already. group, item: the panel of a group or of one workout.
// way: "online" for the calendar of what trainees do alone, by the days of their programs.
type Params = { way?: string; w?: string; view?: string; new?: string; d?: string; rel?: string; group?: string; item?: string };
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
  const item = isUuid(sp.item) ? data.items.entries.find((e) => e.type === "workout" && e.id === sp.item) : undefined;
  const open: Open = data.group ? { type: "group", id: data.group.id } : item ? { type: "item", id: item.id }
    : sp.new === "1" || isUuid(sp.rel) ? { type: "new", day: isDay(sp.d) ? sp.d : data.days.includes(today) ? today : data.day, rel: isUuid(sp.rel) ? sp.rel : undefined } : null;
  return (
    <>
      {isUuid(sp.group) && !data.group && <p className="banner banner--info" role="status" style={{ marginBottom: 16 }}><Icon name="info" />האימון הקבוצתי לא נמצא.</p>}
      {isUuid(sp.item) && !item && <p className="banner banner--info" role="status" style={{ marginBottom: 16 }}><Icon name="info" />האימון לא נמצא בשבוע הזה. ייתכן שהמועד שלו השתנה מאז.</p>}
      <Board way={(item ? item.kind === "self" : sp.way === "online") ? "self" : "coach"} view={view} day={data.day} days={data.days} today={today} entries={data.items.entries} more={data.items.more} names={data.names} rules={data.rules} open={open} />
    </>
  );
}
