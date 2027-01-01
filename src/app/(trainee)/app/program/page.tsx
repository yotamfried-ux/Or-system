import Link from "next/link";
import { requireService } from "@/lib/session";
import { readPage } from "@/server/trainee";
import { readGroups, readHistory, readLater, readProgram, readWeek, wayOf, type Booked, type InUse, type Listed, type Way, type Week } from "@/server/program";
import { addDaysIso, dayShort, formatDate, formatTime, localDate, weekRange, workoutTime } from "@/lib/dates";
import { isFrozen, weekDays, weekText } from "@/lib/week-progress";
import { groupLabels } from "@/lib/programs/model";
import { amountLine, effortLine } from "@/lib/programs/line";
import { summarize } from "@/lib/workout/measure";
import { demoFile } from "@/lib/demo-file";
import { demoFor } from "@/lib/demos";
import { EffortHelp } from "@/components/effort";
import { Ranges } from "@/components/ranges";
import { Icon } from "@/components/ui/icons";
import { Sunrise } from "@/components/ui/brand";
import { WeekSun } from "@/components/ui/week-sun";
import { GroupsLink } from "@/components/groups/groups-link";
import { groupsHref, type GroupItem } from "@/lib/groups";
import { StartWorkoutButton } from "../start-button";
import { ItemActions } from "./item-actions";
import "./program.css";

export const metadata = { title: "התוכנית" };
const parts = [["week", "השבוע"], ["workouts", "האימונים"], ["history", "היסטוריה"]] as const;
const ways: [Way | undefined, string][] = [[undefined, "הכול"], ["online", "אונליין"], ["frontal", "פרונטלי"]];
const stateLabel: Record<string, string> = { planned: "מתוכנן", in_progress: "בביצוע", completed: "בוצע", partial: "חלקי", cancelled: "בוטל" };
type Params = { way?: string; part?: string; week?: string; workout?: string; upcoming?: string; history?: string };
const pageNumber = (v?: string) => typeof v === "string" && /^[1-9]\d{0,6}$/.test(v) ? Number(v) : 1;
/** The Sunday of any day. Anything that is not a day of these years is this week. */
const sundayOf = (v: unknown) => weekRange(typeof v === "string" && /^20[2-9]\d-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) ? new Date(v + "T12:00:00Z") : new Date()).start;

export default async function TraineeProgram({ searchParams }: { searchParams: Promise<Params> }) {
  const s = await requireService();
  if (!s.relationshipId) return <div className="panel empty"><h3>החשבון עוד לא מחובר לאור</h3></div>;
  const params = await searchParams, rel = s.relationshipId;
  const way = ways.find(([k]) => k && k === params.way)?.[0];
  const part = parts.find(([key]) => key === params.part)?.[0] ?? "week";
  const now = weekRange(), start = sundayOf(params.week), upcoming = pageNumber(params.upcoming), history = pageNumber(params.history);
  let body: React.ReactNode;
  if (part === "week") {
    const [week, later, groups] = await readPage(() => Promise.all([readWeek(rel, start), start === now.start ? readLater(rel, addDaysIso(start, 7), upcoming, way) : null, readGroups()]));
    body = <ThisWeek way={way} week={week} later={later} groups={groups} page={upcoming} today={now.today} current={now.start} />;
  } else if (part === "workouts") {
    const program = await readPage(() => readProgram(rel));
    body = program ? <Workouts program={program} chosen={params.workout} /> : <div className="panel empty"><h2>עוד אין כאן תוכנית</h2><p>כשאור תבנה לך תוכנית, האימונים והתרגילים יופיעו כאן.</p></div>;
  } else {
    const list = await readPage(() => readHistory(rel, history));
    body = <section className="panel stack" aria-labelledby="history">
      <div className="panel-title"><h2 id="history">היסטוריית אימונים</h2></div>
      <List list={list} page={history} today={now.today} empty="עדיין אין אימונים בהיסטוריה." label="היסטוריית אימונים" href={(n) => `/app/program?part=history&history=${n}`} />
    </section>;
  }
  return (
    <div className="pr">
      <header className="page-head"><h1>התוכנית שלי</h1></header>
      <nav className="tabs" aria-label="חלקי התוכנית">
        {parts.map(([key, label]) => <Link key={key} href={key === "week" ? "/app/program" : `/app/program?part=${key}`} aria-current={part === key ? "page" : undefined}>{label}</Link>)}
      </nav>
      {body}
    </div>
  );
}

/** What a workout says about itself, the same in the week and in the lists. A workout without a program is recorded by Or, so until she does nothing is said about it. */
function About({ r, today }: { r: Booked; today: string }) {
  const date = localDate(r.scheduled_at), past = date < today;
  const state = r.state !== "planned" ? stateLabel[r.state] ?? r.state : r.missed ? "לא התקיים" : !past ? stateLabel.planned : r.open ? "" : "לא בוצע";
  return <>
    <span className="meta">{[state, r.grouped ? "מפגש קבוצתי" : r.kind === "self" ? "אונליין" : r.open ? "" : "פרונטלי"].filter(Boolean).join(", ")}</span>
    {r.move === "waiting" && <span className="tc-row__wait"><Icon name="clock" size={16} />ממתין לאישור של אור</span>}
    {r.move === "declined" && r.asked && <span className="meta">המעבר ל{formatDate(r.asked, { weekday: "long", day: "numeric", month: "numeric" })}, {formatTime(r.asked)} לא אושר. האימון נשאר במועד הזה.</span>}
    {r.grouped && r.state === "planned" && !past && <span className="meta">את המועד קובעת אור</span>}
  </>;
}
const named = (r: Booked) => <span className="sr-only"> {r.label} {formatDate(r.scheduled_at)} {workoutTime(r.scheduled_at)}</span>;
function Acts({ r, today, start = false }: { r: Booked; today: string; /** Starts from here, and not only through the workout's own page. */ start?: boolean }) {
  const date = localDate(r.scheduled_at), finished = r.state === "completed" || r.state === "partial";
  const ready = r.state === "in_progress" || (r.state === "planned" && date === today);
  return <>
    {!r.open && start && ready && <StartWorkoutButton calendarWorkoutId={r.id} resume={r.state === "in_progress"} />}
    {!r.open && (finished || (!start && ready)) && <Link className="btn btn--sm btn--quiet" prefetch={false} href={`/app/workout/${r.id}`}>{finished ? "לסיכום" : "לאימון"}{named(r)}</Link>}
    {start && r.current && r.key && r.state === "planned" && date >= today && <Link className="btn btn--sm btn--quiet" prefetch={false} href={`/app/program?part=workouts&workout=${encodeURIComponent(r.key)}#w-${r.key}`}>מה באימון{named(r)}</Link>}
    {r.grouped && r.state === "planned" && r.scheduled_at > new Date() && <Link className="btn btn--sm btn--quiet" prefetch={false} href={groupsHref}>פרטים ויציאה{named(r)}</Link>}
    {r.state === "planned" && date >= today && !r.grouped &&
      <ItemActions key={r.revision} id={r.id} revision={r.revision} label={r.label} date={date} time={r.has_time ? formatTime(r.scheduled_at) : ""} withOr={r.kind === "coach"} />}
  </>;
}

function List({ list, page, today, empty, label, href }: { list: Listed; page: number; today: string; empty: string; label: string; href: (n: number) => string }) {
  return <>
    {list.rows.length ? <ul className="tc-list">{list.rows.map((r) => (
      <li key={r.id} className="tc-row">
        <p className="tc-row__when"><b>{formatDate(r.scheduled_at, { weekday: "long" })},</b> <span className="num">{formatDate(r.scheduled_at, { day: "numeric", month: "numeric", year: "numeric" })}</span> <span className="num tc-row__time">{r.has_time ? <>בשעה {formatTime(r.scheduled_at)}</> : "בלי שעה"}</span></p>
        <div className="tc-row__what"><b>{r.label}</b><About r={r} today={today} /></div>
        <div className="row tc-row__acts"><Acts r={r} today={today} /></div>
      </li>))}</ul> : <p className="muted">{page > 1 ? "אין אימונים בעמוד זה." : empty}</p>}
    {(page > 1 || list.more) && <nav className="row" aria-label={label}>
      {page > 1 && <Link href={href(page - 1)}>לעמוד הקודם</Link>}
      <span>עמוד {page}</span>
      {list.more && <Link href={href(page + 1)}>לעמוד הבא</Link>}
    </nav>}
  </>;
}

const dayName = (d: string) => formatDate(d + "T12:00:00Z", { weekday: "long" }).replace(/^יום /, "");
const dayMonth = (d: string) => formatDate(d + "T12:00:00Z", { day: "numeric", month: "numeric" });

function ThisWeek({ way, week, later, groups, page, today, current }: { way?: Way; week: Week; later: Listed | null; groups: GroupItem[]; page: number; today: string; current: string }) {
  const { start, freezes, progress } = week, workouts = way ? week.workouts.filter((w) => wayOf(w) === way) : week.workouts, days = weekDays(start), when = start < current ? "past" : start > current ? "future" : "now";
  const words = weekText(progress, when), frozenNow = isFrozen(today, freezes);
  const title = start === current ? "השבוע" : start === addDaysIso(current, 7) ? "השבוע הבא" : start === addDaysIso(current, -7) ? "השבוע הקודם" : `שבוע ${dayMonth(start)}`;
  // Days without a workout stand together: "שני ושלישי: מנוחה".
  type Entry = { workout: Booked } | { days: string[]; frozen: boolean };
  const entries: Entry[] = [];
  for (const day of days) {
    const on = workouts.filter((w) => localDate(w.scheduled_at) === day), last = entries.at(-1), frozen = isFrozen(day, freezes);
    if (way && !on.length) continue; // Of one way only, so nothing is said about the other days.
    if (on.length) entries.push(...on.map((workout) => ({ workout })));
    else if (last && "days" in last && last.frozen === frozen) last.days.push(day);
    else entries.push({ days: [day], frozen });
  }
  const to = (q: Record<string, string | number | undefined>) => { const s = new URLSearchParams(Object.entries({ way, ...q }).flatMap(([k, v]) => v === undefined ? [] : [[k, String(v)]])).toString(); return "/app/program" + (s && "?" + s); };
  const shown = start === current ? undefined : start;
  return <>
    {(week.both || way) && <nav className="seg pr-way" aria-label="איזה אימונים להציג">{ways.map(([key, label]) =>
        <Link key={label} href={to({ way: key, week: shown })} aria-current={way === key ? "page" : undefined} scroll={false}>{label}</Link>)}</nav>}
    <div className="pr-week">
      <div className="pr-nav">
        <Link className="iconbtn" href={to({ week: addDaysIso(start, -7) })} aria-label="לשבוע הקודם" scroll={false}><Icon name="back" /></Link>
        <div><h2 id="week">{title}</h2><p className="meta num"><bdi>{dayMonth(start)}</bdi> עד <bdi>{dayMonth(days[6])}</bdi></p></div>
        <Link className="iconbtn" href={to({ week: addDaysIso(start, 7) })} aria-label="לשבוע הבא" scroll={false}><Icon name="arrow" /></Link>
      </div>
      <section className="panel pr-sun" aria-label="סיכום השבוע">
        <WeekSun progress={progress} row><b>{words.title}</b>{words.note && <span className="muted">{words.note}</span>}
          {when !== "now" && <Link href={to({})}>לשבוע הזה</Link>}</WeekSun>
      </section>
      <GroupsLink items={groups} />
      <section className="pr-days" aria-labelledby="week">
        {!workouts.length && (way ? <p className="panel">{way === "online" ? "אין אימוני אונליין בשבוע הזה." : "אין אימונים פרונטליים בשבוע הזה."}</p> : progress.frozen < 7 ? <p className="panel">{when === "past" ? "בשבוע הזה לא נקבעו אימונים." : "אור עוד לא קבעה אימונים לשבוע הזה. כשהם ייקבעו, הם יופיעו כאן."}</p>
          : <p className="panel">{frozenNow ? "המסגרת מוקפאת, ואין אימונים השבוע. כל מה שנרשם שמור." : "המסגרת מוקפאת בשבוע הזה, ואין בו אימונים."}</p>)}
        {!!workouts.length && <ol className="path">{entries.map((e) => {
          if ("days" in e) return <li key={e.days[0]} className="path__rest"><i aria-hidden="true" /><span>{e.days.length < 3 ? e.days.map(dayName).join(" ו") : `${dayName(e.days[0])} עד ${dayName(e.days.at(-1)!)}`}: {e.frozen ? "הקפאה" : "מנוחה"}</span></li>;
          const r = e.workout, date = localDate(r.scheduled_at);
          const look = r.state === "completed" ? "is-done" : r.state === "partial" ? "is-partial" : r.state === "in_progress" || (r.state === "planned" && date === today) ? "is-now" : r.state === "cancelled" || r.missed || date < today ? "is-off" : "";
          return (
            <li key={r.id} className={look} aria-current={date === today ? "date" : undefined}>
              <span className="path__mark" aria-hidden="true">{look === "is-done" ? <Icon name="check" /> : look === "is-now" ? <Sunrise size={22} /> : dayShort(date)}</span>
              <div className="path__card">
                <p className="tc-row__when"><b>{date === today ? "היום" : formatDate(r.scheduled_at, { weekday: "long" })},</b> <span className="num">{dayMonth(date)}</span> <span className="num tc-row__time">{r.has_time ? <>בשעה {formatTime(r.scheduled_at)}</> : "בלי שעה"}</span></p>
                <h3>{r.label}</h3>
                <div className="tc-row__what"><About r={r} today={today} /></div>
                <div className="row tc-row__acts"><Acts r={r} today={today} start /></div>
              </div>
            </li>
          );
        })}</ol>}
      </section>
      {later && <section className="panel stack pr-later" aria-labelledby="upcoming">
        <div className="panel-title"><h2 id="upcoming">בהמשך</h2></div>
        <List list={later} page={page} today={today} empty={way === "online" ? "אחרי השבוע הזה אין אימוני אונליין." : way ? "אחרי השבוע הזה אין אימונים פרונטליים." : "אחרי השבוע הזה עוד לא נקבעו אימונים."} label="בהמשך" href={(n) => to({ upcoming: n }) + "#upcoming"} />
      </section>}
    </div>
  </>;
}

function Workouts({ program, chosen }: { program: InUse; chosen?: string }) {
  const { workouts, next, english, previous } = program;
  const open = workouts.find((w) => w.key === chosen)?.key ?? next ?? workouts[0]?.key;
  return <>
    <p className="muted">מה שאור בנתה לך. ליד כל תרגיל מופיע מה שנרשם בפעם האחרונה שבוצע.</p>
    {workouts.some((w) => w.groups.some((g) => g.exercises.some((e) => effortLine(e.sets)))) && <div><EffortHelp><button type="button" className="effort-ask">מה זה RPE?</button></EffortHelp></div>}
    <div className="pr-all">{workouts.map((w) => (
      <details key={w.key} id={`w-${w.key}`} className="panel fold" open={w.key === open}>
        <summary><h2 className="fold__t">{w.name}</h2>{w.key === next && <span className="chip chip--schedule">הבא בתור</span>}</summary>
        <div className="fold__in">{w.groups.map((g, i) => (
          <div key={i} className={g.type === "regular" ? undefined : "pr-linked"}>
            {g.type !== "regular" && <p className="meta"><b>{groupLabels[g.type]}</b></p>}
            <ul className="pr-ex">{g.exercises.map((e, j) => {
              const name = e.display_name ?? "תרגיל", demo = demoFor(english.get(e.exercise_id), name), before = previous.get(e.exercise_id);
              return <li key={j}>
                {demo ? <img src={demoFile(demo, "png")} alt="" width={56} height={56} loading="lazy" decoding="async" /> : <span className="pr-ex__none" aria-hidden="true"><Icon name="dumbbell" /></span>}
                <div><h3>{name}</h3><p className="meta">{e.sets.length === 1 ? "סט אחד" : `${e.sets.length} סטים`} · <Ranges text={amountLine(e.sets)} />{effortLine(e.sets) && <> · <b><Ranges text={effortLine(e.sets)} /></b></>}</p>
                  <p className="meta">{before ? <>בפעם הקודמת: <b>{summarize(before).split(" · ").map((x, n) => <span key={n}>{n > 0 && " · "}<span className="pr-ex__one">{x}</span></span>)}</b></> : "עוד לא נרשם ביצוע"}</p></div>
              </li>;
            })}</ul>
          </div>))}</div>
      </details>))}</div>
  </>;
}
