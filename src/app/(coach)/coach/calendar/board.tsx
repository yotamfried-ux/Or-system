"use client";
import { WAY } from "@/lib/price";
import * as Popover from "@radix-ui/react-popover";
import Link from "next/link";
import { useEffect, useMemo, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { askNow } from "@/components/chat/live";
import { Icon } from "@/components/ui/icons";
import { UndoProvider, useUndo } from "@/components/ui/undo-bar";
import { attempt } from "@/lib/attempt";
import { SHOW_ITEM, clock, closedParts, lanes, minuteOf, shownHours, type Kind } from "@/lib/calendar";
import { addDaysIso, addMonthsIso, dayShort, formatDate, formatTime } from "@/lib/dates";
import { useMedia } from "@/lib/media-query";
import type { ActionResult } from "@/lib/rpc";
import { changeGroup, changeWorkout, undoCalendar, type Outcome, type Scope } from "./actions";
import type { Entry, Rules } from "./data";
import { Asking, GroupPanel, ItemPanel, NewPanel, type Ask, type Draft } from "./panels";
import { useDrag, movable, type Drag } from "./use-drag";

export type View = "day" | "week" | "month";
export type Open = { type: "group" | "item"; id: string } | { type: "new"; day: string; rel?: string } | null;
type Panel = { type: "item" | "group"; id: string } | { type: "new"; draft: Draft; n: number } | null;
type Filter = { rel: string; cancelled: boolean };
type Props = { way: Kind; view: View | null; day: string; days: string[]; today: string; entries: Entry[]; more: boolean; names: { rel: string; name: string }[]; rules: Rules; open: Open };

const noon = (day: string) => day + "T12:00:00Z";
const num = (day: string) => Number(day.slice(8));
const longDay = (day: string) => formatDate(noon(day));
const states: Record<string, string> = { planned: "מתוכנן", in_progress: "בביצוע", completed: "בוצע", partial: "חלקי", missed: "לא בוצע", unmarked: "עוד לא סומן", cancelled: "בוטל" };
/** What an item says about itself besides its name. */
const says = (e: Entry) => e.was || e.asks ? "לאישור" : e.open && e.state === "missed" ? "לא התקיים" : states[e.state];
const marks = { completed: "check", partial: "minus", missed: "x", in_progress: "play" } as const;
const href = (view: View, day: string, way: Kind) => `/coach/calendar?view=${view}&w=${day}${way === "self" ? "&way=online" : ""}`;

export function Board(props: Props) { return <UndoProvider><Calendar {...props} /></UndoProvider>; }

const amount = (n: number) => n === 0 ? "אין אימונים" : n === 1 ? "אימון אחד" : `${n} אימונים`;
const crowd = (n: number) => n === 0 ? "עוד אין משתתפות" : n === 1 ? "משתתפת אחת" : `${n} משתתפות`;

/** What is not written on an item but matters to someone who only hears it. */
const Rest = ({ e }: { e: Entry }) => <span className="sr-only">, {[e.hasTime ? "עד " + clock(e.start + e.minutes) : "בלי שעה", e.kind === "self" ? WAY.online : e.type === "group" ? "אימון קבוצתי" : WAY.frontal,
  !e.was && e.state === "planned" && states.planned].filter(Boolean).join(", ")}</span>;

function Item({ e, open, lifted, style, short }: { e: Entry; open: (e: Entry) => void; lifted: boolean; style?: React.CSSProperties; short?: boolean }) {
  const mark = marks[e.state as keyof typeof marks];
  return <button type="button" data-entry={e.id} onClick={() => open(e)} style={style}
    className={`ev is-${e.state} ${e.was || e.asks ? "is-waiting" : ""} ${e.type === "group" ? "is-group" : ""} ${movable(e) ? "is-movable" : ""} ${lifted ? "is-lifted" : ""} ${short ? "is-short" : ""}`}>
    <b><bdi>{e.name}</bdi></b>
    <small>{e.type === "group" ? <Icon name="users" size={14} /> : e.was ? <Icon name="inbox" size={14} /> : mark && <Icon name={mark} size={14} />}
      {e.hasTime && <bdi className="num">{clock(e.start)}</bdi>} <span>{e.was || e.asks || e.state !== "planned" ? says(e) : e.type === "group" ? crowd(e.people) : e.workout}</span></small><Rest e={e} />
  </button>;
}

function Calendar({ way: opened, view, day, days, today, entries: stored, more, names, rules, open: asked }: Props) {
  const undo = useUndo();
  const live = useSyncExternalStore(() => () => {}, () => true, () => false);
  const phone = useMedia("(max-width: 899px)");
  const [filter, setFilter] = useState<Filter>({ rel: "", cancelled: false });
  const [way, setWay] = useState(opened), online = way === "self";
  const count = useRef(1);
  const first = (o: Open): Panel => o?.type === "new" ? { type: "new", draft: { day: o.day, rel: o.rel }, n: 0 } : o;
  const [panel, setPanel] = useState<Panel>(() => first(asked));
  // A link inside the application may ask for a panel while this page is already open.
  const wish = asked ? JSON.stringify(asked) : "", [seen, setSeen] = useState(wish);
  if (seen !== wish) { setSeen(wish); if (asked) { setPanel(first(asked)); setWay(opened); } }
  // The list of requests stands on this page as well. The router does not ask the server again for the address it is on,
  // so a workout that was opened from there and closed is opened again here.
  useEffect(() => {
    const show = (e: Event) => { const id = (e as CustomEvent<string>).detail; const e2 = stored.find((x) => x.id === id); if (e2) { setWay(e2.kind); setPanel({ type: "item", id }); } };
    addEventListener(SHOW_ITEM, show);
    return () => removeEventListener(SHOW_ITEM, show);
  }, [stored]);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [pending, start] = useTransition();
  const [entries, place] = useOptimistic(stored, (list, to: { id: string; day: string; start: number }) => list.map((e) => e.id === to.id ? { ...e, day: to.day, start: to.start } : e));

  const shown = useMemo(() => entries.filter((e) => (filter.cancelled || e.state !== "cancelled") && (!filter.rel || e.members.includes(filter.rel)) && e.kind === way), [entries, filter, way]);
  const { board, drag, know, wasDrag } = useDrag((entry, to, at) => move(entry, to, at));
  useEffect(() => { know(shown); });
  // Every change here may also be an answer to a request.
  useEffect(() => { askNow(); }, [stored]);

  const close = () => {
    setPanel(null);
    // The address asked for this panel. Loading the page again must not open it once more.
    const url = new URL(location.href);
    const asks = ["new", "d", "rel", "group", "item"];
    if (asks.some((k) => url.searchParams.has(k))) { for (const k of asks) url.searchParams.delete(k); history.replaceState(null, "", url); }
  };
  const turn = (to: Kind) => {
    setWay(to);
    const url = new URL(location.href);
    if (to === "self") url.searchParams.set("way", "online"); else url.searchParams.delete("way");
    history.replaceState(null, "", url);
  };
  const openItem = (e: Entry) => { if (!wasDrag()) setPanel({ type: e.type === "group" ? "group" : "item", id: e.id }); };
  const openNew = (draft: Draft) => setPanel({ type: "new", draft, n: count.current++ });
  const done = (text: string, r: Extract<Outcome, { ok: true }>, back?: () => Promise<ActionResult<null>>) => {
    if (back || r.data.undo.length) undo({ text, undo: back ?? (() => undoCalendar(r.data.undo)) });
  };

  function move(entry: Entry, to: string, at: number, scope?: Scope, force = false): void {
    if (entry.series && !scope) return setAsk({ title: "מה להזיז?", text: `${entry.name}, ל${longDay(to)}${entry.hasTime ? ` בשעה ${clock(at)}` : ""}. האימון חוזר כל שבוע.`,
      choices: [{ text: "רק את האימון הזה", run: () => move(entry, to, at, "one") }, { text: "גם את כל הבאים", run: () => move(entry, to, at, "following") }], no: "לא להזיז" });
    setAsk(null);
    start(async () => {
      place({ id: entry.id, day: to, start: at });
      const time = clock(at), common = { id: entry.id, revision: entry.revision, date: to, minutes: entry.minutes, force };
      const r = await attempt<Outcome>(() => entry.type === "group" ? changeGroup({ ...common, time }) : changeWorkout({ ...common, time: entry.hasTime ? time : null, scope: scope ?? "one", kind: entry.kind }));
      if (r.ok) return done(`${entry.name}: ${longDay(to)}${entry.hasTime ? `, ${time}` : ""}`, r);
      if (r.code !== "busy") return setAsk({ title: "האימון נשאר במקומו", text: r.message, choices: [], no: "סגירה" });
      const next = "next" in r && r.next;
      setAsk({ title: "השעה תפוסה", text: r.message, no: "לא להזיז", choices: [
        ...(next ? [{ text: `לקבוע ב־${next.time}, הזמן הפנוי הבא`, run: () => move(entry, next.date, minuteOf(next.time), scope ?? "one") }] : []),
        { text: "לקבוע בכל זאת", run: () => move(entry, to, at, scope ?? "one", true) }] });
    });
  }

  const wide: View = view ?? "week", small: View = view ?? "day";
  const current = live && phone ? small : wide;
  const step = (by: number) => current === "month" ? addMonthsIso(day.slice(0, 7) + "-01", by) : addDaysIso(day, current === "week" ? by * 7 : by);
  const [from, to] = [days[0], days[6]];
  const title = current === "month" ? formatDate(noon(day), { month: "long", year: "numeric" }) : current === "day" ? longDay(day)
    : from.slice(5, 7) === to.slice(5, 7) ? `${num(from)}–${num(to)} ב${formatDate(noon(to), { month: "long" })}` : `${formatDate(noon(from), { day: "numeric", month: "long" })} – ${formatDate(noon(to), { day: "numeric", month: "long" })}`;
  // A phone shows the days themselves right under this, so there the title may be brief.
  const dot = (d: string) => `${num(d)}.${Number(d.slice(5, 7))}`;
  const brief = current === "month" ? title : current === "day" ? formatDate(noon(day), { day: "numeric", month: "long" }) : `${dot(from)}–${dot(to)}`;
  const item = panel?.type === "item" || panel?.type === "group" ? entries.find((e) => e.id === panel.id) : undefined;
  const grid = (list: string[]) => online ? <Alone days={list} {...{ entries: shown, today, rules, drag }} open={openItem} head={current === "week"} /> : <TimeGrid days={list} {...{ entries: shown, today, rules, drag }} open={openItem} add={(d, at) => { if (!wasDrag()) openNew({ day: d, start: at }); }} head={current === "week"} />;
  const draw = (v: View, narrow: boolean) => v === "month" ? <Month {...{ way, day, days, today, rules }} entries={shown} open={openItem} />
    : v === "day" ? <><Strip {...{ way, day, days, today, rules, drag }} entries={shown} />{grid([day])}</>
    : narrow ? <Rows {...{ way, days, today, rules, drag }} entries={shown} open={openItem} add={online ? undefined : (d) => openNew({ day: d })} /> : grid(days);

  return (
    <div className="cal" ref={board} aria-busy={pending}>
      <div className="cal-head"><header className="cal-top"><h1><span className="cal-word">יומן</span></h1>
        {online ? <Link className="btn btn--quiet" href="/coach/programs"><Icon name="edit" /><span className="cal-word">עריכת תוכניות</span></Link>
          : <button type="button" className="btn btn--primary" onClick={() => openNew({ day: days.includes(today) && current !== "day" ? today : day })}><Icon name="plus" /><span className="cal-word">אימון חדש</span></button>}</header>
      <div className="cal-way"><div className="cal-seg" role="group" aria-label="איזה יומן">{([["coach", WAY.frontal], ["self", WAY.online]] as const).map(([k, text]) =>
          <button type="button" key={k} aria-pressed={way === k} onClick={() => turn(k)}>{text}</button>)}</div>
        <p className="meta">{online ? "אימונים שעושים לבד, לפי הימים בתוכנית" : "אימונים שלך עם המתאמנים"}</p></div>
      <div className="cal-bar">
        <nav className="cal-nav" aria-label="מעבר בין תאריכים">
          <Link className="iconbtn" scroll={false} href={href(current, step(-1), way)} aria-label={current === "month" ? "החודש הקודם" : current === "week" ? "השבוע הקודם" : "היום הקודם"}><Icon name="back" /></Link>
          <Link className="iconbtn" scroll={false} href={href(current, step(1), way)} aria-label={current === "month" ? "החודש הבא" : current === "week" ? "השבוע הבא" : "היום הבא"}><Icon name="arrow" /></Link>
          <h2 aria-live="polite"><span className="cal-word">{title}</span><span className="cal-brief" aria-hidden="true">{brief}</span></h2>
        </nav>
        <Link className="btn btn--sm btn--quiet cal-today" scroll={false} href={href(current, today, way)}>היום</Link>
        <nav className="cal-seg" aria-label="תצוגה">{(["day", "week", "month"] as const).map((v) =>
          <Link key={v} scroll={false} href={href(v, v === "day" && current !== "day" && days.includes(today) ? today : day, way)} aria-current={live && current === v ? "page" : undefined}>{v === "day" ? "יום" : v === "week" ? "שבוע" : "חודש"}</Link>)}</nav>
        <FilterLine {...{ filter, setFilter, names }} />
      </div></div>
      {more && <p className="banner banner--info"><Icon name="info" />יש כאן יותר אימונים ממה שאפשר להציג יחד. כדאי לעבור לשבוע או ליום.</p>}
      {/* Without a chosen view a computer opens on the week and a phone on the day. Until the page is alive both are here and the style shows one. */}
      {view && view !== "week" ? <div className="cal-both">{draw(view, false)}</div> : <>
      {(!live || !phone) && <div className="cal-wide">{draw(wide, false)}</div>}
      {(!live || phone) && <div className="cal-narrow">{draw(small, true)}</div>}</>}
      {drag && <p className="cal-drag" style={{ insetBlockStart: drag.y, left: drag.x }}>{formatDate(noon(drag.day), { weekday: "short", day: "numeric", month: "numeric" })}{drag.entry.hasTime && <> · <bdi className="num">{clock(drag.start)}</bdi></>}</p>}
      {panel?.type === "new" && <NewPanel key={panel.n} draft={panel.draft} {...{ rules, today, close, done }} />}
      {item?.type === "workout" && <ItemPanel key={`${item.id}:${item.revision}`} e={item} {...{ rules, today, close, done }} again={(draft) => openNew(draft)} />}
      {panel?.type === "group" && <GroupPanel key={panel.id} id={panel.id} e={item} {...{ rules, today, close, done }} />}
      {ask && <Asking ask={ask} close={() => setAsk(null)} />}
    </div>
  );
}

function FilterLine({ filter, setFilter, names }: { filter: Filter; setFilter: (f: Filter) => void; names: Props["names"] }) {
  const who = names.find((n) => n.rel === filter.rel)?.name ?? "כולם";
  const on = filter.rel || filter.cancelled;
  return <div className="cal-filter">
    <Popover.Root>
      <Popover.Trigger asChild><button type="button" className={`btn btn--sm btn--quiet ${on ? "is-on" : ""}`}><span className="sr-only">סינון. </span><Icon name="filter" size={18} /><span className="cal-filter__t">{who}{filter.cancelled && " · גם מבוטלים"}</span><Icon name="down" size={16} /></button></Popover.Trigger>
      <Popover.Portal><Popover.Content className="cal-pop stack" dir="rtl" align="start" sideOffset={8} collisionPadding={12} aria-label="סינון הלוח">
        <div className="field"><label htmlFor="cf-who">של מי</label><select id="cf-who" className="select" value={filter.rel} onChange={(e) => setFilter({ ...filter, rel: e.target.value })}>
          <option value="">כולם</option>{names.map((n) => <option key={n.rel} value={n.rel}>{n.name}</option>)}</select></div>
        <label className="cal-check"><input type="checkbox" checked={filter.cancelled} onChange={(e) => setFilter({ ...filter, cancelled: e.target.checked })} />להציג גם אימונים שבוטלו</label>
        <Popover.Close asChild><button type="button" className="btn btn--sm btn--primary">סגירה</button></Popover.Close>
      </Popover.Content></Popover.Portal>
    </Popover.Root>
    {on && <button type="button" className="btn btn--sm btn--ghost" onClick={() => setFilter({ rel: "", cancelled: false })}><span className="cal-brief" aria-hidden="true">{who}{filter.cancelled && " · גם מבוטלים"} · </span>ניקוי</button>}
  </div>;
}

type Shared = { entries: Entry[]; today: string; rules: Rules; drag: Drag | null };
const closedText = (rules: Rules, day: string) => rules.closed.includes(day);

function Head({ way, days, today, rules }: { way: Kind; days: string[]; today: string; rules: Rules }) {
  return <div className="tg__head">{way === "coach" && <span />}{days.map((d) => <Link key={d} scroll={false} href={href("day", d, way)} className={d === today ? "is-now" : ""} aria-current={d === today ? "date" : undefined}>
    <span>{formatDate(noon(d), { weekday: "long" }).replace("יום ", "")}</span> <b className="num">{num(d)}</b> {way === "coach" && closedText(rules, d) && <small>סגור</small>}</Link>)}</div>;
}

/** The same days without hours: what each trainee does alone. */
function Alone({ days, entries, today, rules, drag, open, head }: Shared & { days: string[]; open: (e: Entry) => void; head: boolean }) {
  const one = days.length === 1;
  return <div className={`tg tg--alone ${one ? "tg--day" : ""}`} style={{ "--n": days.length } as React.CSSProperties}>
    {head && !one && <Head {...{ days, today, rules }} way="self" />}
    <div className="tg__self">{days.map((d) => { const list = entries.filter((e) => e.day === d);
      return <div key={d} data-drop={d} className={drag && drag.day === d ? "is-target" : ""}>{list.map((e) => <Item key={e.id} e={e} open={open} lifted={drag?.entry.id === e.id} />)}
        {one && !list.length && <p className="cal-none">אין אימונים ביום הזה. ימים קבועים בוחרים בתוך התוכנית של כל מתאמנת.</p>}</div>; })}</div></div>;
}

function TimeGrid({ days, entries, today, rules, drag, open, add, head }: Shared & { days: string[]; open: (e: Entry) => void; add: (day: string, at?: number) => void; head: boolean }) {
  const timed = entries.filter((e) => days.includes(e.day));
  const { from, to } = shownHours(timed, rules.hours);
  const px = (minute: number) => `calc(var(--hour) * ${(minute - from) / 60})`;
  const now = useNow(), body = useRef<HTMLDivElement>(null);
  const hours = Array.from({ length: (to - from) / 60 }, (_, i) => from + i * 60);
  const inside = (e: React.PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.min(from + Math.floor((e.clientY - box.top) / box.height * (to - from) / 30) * 30, to - 30);
  };
  return <div className={`tg ${days.length === 1 ? "tg--day" : ""}`} style={{ "--n": days.length } as React.CSSProperties}>
    {head && days.length > 1 && <Head {...{ days, today, rules }} way="coach" />}
    <div className="tg__body" ref={body} style={{ height: `calc(var(--hour) * ${(to - from) / 60})` }}>
      <div className="tg__hours" aria-hidden="true">{hours.map((h) => <span key={h} className="num" style={{ top: px(h) }}>{h > from && clock(h)}</span>)}</div>
      {days.map((d) => {
        const list = timed.filter((e) => e.day === d), lane = lanes(list.filter((e) => e.state !== "cancelled"));
        // The same press works for a mouse and a finger. For a keyboard there is the "new workout" button, which asks for day and hour.
        return <div key={d} className={`tg__day ${d === today ? "is-now" : ""}`} data-drop={d} data-from={from} data-to={to}
          onPointerMove={(e) => { if (e.pointerType === "mouse") e.currentTarget.style.setProperty("--at", String((inside(e) - from) / 60)); }}
          onClick={(e) => { if (e.target === e.currentTarget) add(d, inside(e)); }}>
          {closedParts(d, from, to, rules.hours, rules.closed.includes(d)).map(([a, b]) => <i key={a} className="tg__off" style={{ top: px(a), height: `calc(var(--hour) * ${(b - a) / 60})` }} />)}
          <i className="tg__spot" aria-hidden="true"><Icon name="plus" size={16} /></i>
          {d === today && now >= from && now <= to && <i className="tg__line" style={{ top: px(now) }} />}
          {list.map((e) => { const at = lane.get(e.id) ?? { lane: 0, of: 1 };
            return <Item key={e.id} e={e} open={open} short={e.minutes < 45} lifted={drag?.entry.id === e.id}
              style={{ top: px(e.start), height: `calc(var(--hour) * ${Math.min(e.minutes, to - e.start) / 60} - 2px)`, insetInlineStart: `calc(${at.lane / at.of * 100}% + 2px)`, width: `calc(${100 / at.of}% - 4px)` }} />; })}
          {drag && drag.day === d && <div className="ev tg__land" style={{ top: px(drag.start), height: `calc(var(--hour) * ${drag.entry.minutes / 60} - 2px)` }}><b><bdi>{drag.entry.name}</bdi></b><small className="num">{clock(drag.start)}</small></div>}
        </div>;
      })}
    </div>
  </div>;
}

/** Minutes since midnight in Israel, again every minute. */
function useNow() {
  const minute = useSyncExternalStore((changed) => { const t = setInterval(changed, 20_000); return () => clearInterval(t); }, () => minuteOf(formatTime(new Date())), () => -1);
  return minute;
}

function Strip({ way, day, days, entries, today, rules, drag }: Shared & { way: Kind; day: string; days: string[] }) {
  return <nav className="cal-strip" aria-label="ימי השבוע">{days.map((d) => { const n = entries.filter((e) => e.day === d && e.state !== "cancelled").length;
    return <Link key={d} scroll={false} href={href("day", d, way)} data-drop={d} className={drag?.day === d ? "is-target" : ""} aria-current={d === day ? "date" : undefined}>
      <span>{dayShort(d)}</span> <b className={`num ${d === today ? "is-now" : ""}`}>{num(d)}</b><span className="sr-only">, {amount(n)}{way === "coach" && closedText(rules, d) && ", יום סגור"}</span><i className={n ? "" : "is-none"} /></Link>; })}</nav>;
}

/** The week on a phone: seven days under each other, each with everything in it. */
function Rows({ way, days, entries, today, rules, drag, open, add }: Shared & { days: string[]; way: Kind; open: (e: Entry) => void; add?: (day: string) => void }) {
  return <ol className="cal-rows">{days.map((d) => { const list = entries.filter((e) => e.day === d);
    return <li key={d} data-drop={d} className={`${d === today ? "is-now" : ""} ${drag?.day === d ? "is-target" : ""}`} aria-current={d === today ? "date" : undefined}>
      <Link scroll={false} href={href("day", d, way)}><span>{dayShort(d)}</span> <b className="num">{num(d)}</b><span className="sr-only"> ליום הזה</span></Link>
      <div>{list.map((e) => <Item key={e.id} e={e} open={open} lifted={drag?.entry.id === e.id} />)}
        {!list.length && <span className="meta">{way === "coach" && closedText(rules, d) ? "יום סגור" : "אין אימונים"}</span>}</div>
      {add && <button type="button" className="iconbtn" aria-label={`אימון חדש ב${longDay(d)}`} onClick={() => add(d)}><Icon name="plus" size={18} /></button>}
    </li>; })}</ol>;
}

function Month({ way, day, days, entries, today, rules, open }: { way: Kind; day: string; days: string[]; entries: Entry[]; today: string; rules: Rules; open: (e: Entry) => void }) {
  return <div className="mo"><div className="mo__head" aria-hidden="true">{days.slice(0, 7).map((d) => <span key={d}>{dayShort(d)}</span>)}</div>
    <ol>{days.map((d) => { const list = entries.filter((e) => e.day === d);
      return <li key={d} className={`${d.slice(0, 7) !== day.slice(0, 7) ? "is-out" : ""} ${d === today ? "is-now" : ""}`} aria-current={d === today ? "date" : undefined}>
        <Link scroll={false} href={href("day", d, way)}><b className="num">{num(d)}</b><span className="sr-only"> ב{formatDate(noon(d), { month: "long" })}, {amount(list.length)} </span>{way === "coach" && closedText(rules, d) && <small>סגור</small>}<i className={list.length ? "" : "is-none"} /></Link>
        <div className="mo__items">{list.slice(0, 3).map((e) => <button type="button" key={e.id} className={`mo__ev is-${e.state} ${e.was || e.asks ? "is-waiting" : ""}`} onClick={() => open(e)}>{e.hasTime && <bdi className="num">{clock(e.start)}</bdi>} <bdi>{e.name}</bdi><span className="sr-only">, {says(e)}</span><Rest e={{ ...e, state: "" }} /></button>)}
          {list.length > 3 && <Link scroll={false} href={href("day", d, way)} className="mo__more">עוד {list.length - 3}<span className="sr-only"> אימונים ב{longDay(d)}</span></Link>}</div>
      </li>; })}</ol></div>;
}
