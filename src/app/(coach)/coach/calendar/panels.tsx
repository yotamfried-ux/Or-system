"use client";
import { WAY } from "@/lib/price";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/ui/icons";
import { attempt } from "@/lib/attempt";
import { clock, following, lengthRange, minuteOf, span, validLength, type Kind } from "@/lib/calendar";
import { addDaysIso, formatDate, formatTime, localDate, localInstant } from "@/lib/dates";
import type { ActionResult } from "@/lib/rpc";
import { answerMove, answerRequest, bookGroup, bookWorkout, cancelGroup, cancelWorkout, changeGroup, changeSignUp, changeWorkout, groupDetails, joiners, joinGroup, leaveGroup, markWorkouts, people, restoreWorkout, undoCalendar, unmarkWorkouts, type Busy, type Joining, type Outcome, type Scope } from "./actions";
import type { Entry, GroupDetails, Joiner, Person, Rules, SignUp } from "./data";

export type Ask = { title: string; text: string; choices: { text: string; run: () => void }[]; no: string };
/** What is known before the panel opens. */
export type Draft = { day: string; start?: number; rel?: string; key?: string; kind?: Kind; minutes?: number; free?: boolean };
type Undo = () => Promise<ActionResult<null>>;
/** Says what was done and offers to take it back: with the rows that came back, or with a command of its own. */
type Done = (text: string, r: Extract<Outcome, { ok: true }>, back?: Undo) => void;
type Refusal = Exclude<Outcome, { ok: true }>;

const long = (day: string) => /^\d{4}-\d\d-\d\d$/.test(day) ? formatDate(day + "T12:00:00Z") : "";
const short = (day: string) => formatDate(day + "T12:00:00Z", { weekday: "long", day: "numeric", month: "numeric" });
const states: Record<string, [string, string]> = { planned: ["מתוכנן", "chip--schedule"], in_progress: ["בביצוע", "chip--now"], completed: ["בוצע", "chip--ok"], partial: ["בוצע חלקית", "chip--progress"], missed: ["לא בוצע", "chip--warn"], unmarked: ["עוד לא סומן", "chip--now"], cancelled: ["בוטל", ""] };
const scopes: [Scope, string][] = [["one", "רק האימון הזה"], ["following", "האימון הזה והבאים"], ["all", "כל האימונים שנשארו"]];

/** One frame for every panel: closes with X, Escape and a press outside, and gives the focus back. */
function Frame({ title, text, close, children }: { title: React.ReactNode; text?: React.ReactNode; close: () => void; children: React.ReactNode }) {
  return <Dialog.Root open onOpenChange={(next) => { if (!next) close(); }}><Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
    <Dialog.Content className="dialog dialog--sheet cal-panel" dir="rtl" {...(text ? {} : { "aria-describedby": undefined })}>
      <div className="cal-panel__top"><Dialog.Title>{title}</Dialog.Title><Dialog.Close asChild><button type="button" className="iconbtn" aria-label="סגירה"><Icon name="x" size={18} /></button></Dialog.Close></div>
      {text && <Dialog.Description className="muted">{text}</Dialog.Description>}
      {children}
    </Dialog.Content></Dialog.Portal></Dialog.Root>;
}

export function Asking({ ask, close }: { ask: Ask; close: () => void }) {
  return <Frame title={ask.title} text={ask.text} close={close}><div className="cal-acts">
    {ask.choices.map((c, i) => <button key={c.text} type="button" className={`btn ${i ? "btn--quiet" : "btn--primary"}`} onClick={c.run}>{c.text}</button>)}
    <button type="button" className="btn btn--ghost" onClick={close}>{ask.no}</button></div></Frame>;
}

/** Sends one command and keeps what it refused, until something in the form changes. */
function useSend(close: () => void, done: Done) {
  const [pending, start] = useTransition();
  const [no, setNo] = useState<Refusal | null>(null);
  const send = (run: () => Promise<Outcome>, text: string, back?: Undo) => { if (pending) return; setNo(null); start(async () => {
    const r = await attempt(run);
    if (!r.ok) return setNo(r);
    close(); done(text, r, back);
  }); };
  return { pending, no, send, clear: () => setNo(null) };
}

function Refused({ no, pending, take, anyway, text = "לקבוע בכל זאת" }: { no: Refusal | null; pending: boolean; take?: (next: NonNullable<Busy["next"]>) => void; anyway?: () => void; text?: string }) {
  if (!no) return null;
  if (no.code !== "busy" || !anyway) return <p className="banner banner--urgent" role="alert">{no.message}</p>;
  const next = "next" in no ? no.next : null;
  return <div className="banner banner--warn" role="alert"><div className="stack-sm"><span>{no.message}{next && take && <> הזמן הפנוי הבא: <bdi className="num">{next.time}</bdi>.</>}</span>
    <span className="row">{next && take && <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => take(next)}>לקבוע ב־{next.time}</button>}
      <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={anyway}>{text}</button></span></div></div>;
}

const signUps: [SignUp["signUp"], string, string][] = [[null, "סגורה", "רק את מוסיפה משתתפות."], ["open", "פתוחה", "כל מתאמנת עם מסלול קבוצתי נרשמת מיד."], ["approval", "באישור שלך", "כל בקשה מחכה לתשובה שלך, והמקום נשמר עד אז."]];
/** Whether trainees sign up for this group by themselves, and for how many places. */
function SignUpFields({ id, value, set, general, disabled }: { id: string; value: SignUp; set: (v: SignUp) => void; general: number | null; disabled: boolean }) {
  return <><fieldset className="field"><legend className="label">הרשמה של מתאמנות</legend><div className="choices">{signUps.map(([v, text]) =>
      <label className="choice" key={text}><input type="radio" name={`${id}-su`} checked={value.signUp === v} disabled={disabled} onChange={() => set({ signUp: v, capacity: value.capacity ?? (v ? general : null) })} /><span>{text}</span></label>)}</div>
      <span className="hint">{signUps.find(([v]) => v === value.signUp)![2]}{value.signUp && " כשאין מקום נפתחת רשימת המתנה."}</span></fieldset>
    <div className="field"><label htmlFor={`${id}-cap`}>כמה מקומות יש</label><input id={`${id}-cap`} type="number" inputMode="numeric" className="input num cal-cap" min={1} max={40} required={!!value.signUp} disabled={disabled} value={value.capacity ?? ""} onChange={(e) => set({ ...value, capacity: e.target.value === "" ? null : Number(e.target.value) })} />
      {!value.signUp && <span className="hint">אפשר להשאיר ריק.</span>}</div></>;
}

type When = { day: string; time: string; minutes: number };
/** A closed day binds trainees, not the coach. She is told, and goes on. */
function ClosedNote({ rules, day, weeks = 1 }: { rules: Rules; day: string; weeks?: number }) {
  const n = day ? Array.from({ length: weeks }, (_, i) => addDaysIso(day, i * 7)).filter((d) => rules.closed.includes(d)).length : 0;
  return n > 0 && <p className="meta">{weeks === 1 ? "היום הזה מסומן כיום סגור. אפשר לקבוע בו." : `${n === 1 ? "אחד המועדים הוא ביום סגור" : `${n} מהמועדים הם בימים סגורים`}. אפשר לקבוע גם בהם.`}</p>;
}

/** One press for a usual length, and any other one in numbers. */
function LengthField({ id, minutes, lengths, set, disabled }: { id: string; minutes: number; lengths: number[]; set: (m: number) => void; disabled: boolean }) {
  const [other, setOther] = useState(!lengths.includes(minutes)), box = useRef<HTMLInputElement>(null);
  return <fieldset className="field"><legend className="label">משך, בדקות</legend><div className="choices cal-len">
    {lengths.map((m) => <label className="choice" key={m}><input type="radio" name={`${id}-m`} checked={!other && minutes === m} disabled={disabled} onChange={() => { setOther(false); set(m); }} /><span className="num">{m}</span></label>)}
    <label className="choice"><input type="radio" name={`${id}-m`} checked={other} disabled={disabled} onChange={() => { setOther(true); requestAnimationFrame(() => box.current?.select()); }} /><span>אחר</span></label></div>
    {other && <div className="cal-other"><label htmlFor={`${id}-mo`}>כמה דקות</label><input ref={box} id={`${id}-mo`} type="number" inputMode="numeric" className="input num" required min={lengthRange.min} max={lengthRange.max} disabled={disabled} value={minutes || ""} onChange={(e) => set(Number(e.target.value))} />
      <span className="hint">בין {lengthRange.min} ל־{lengthRange.max}</span></div>}</fieldset>;
}

function WhenFields({ id, when, set, rules, optional, disabled }: { id: string; when: When; set: (w: When) => void; rules: Rules; optional?: boolean; disabled: boolean }) {
  const times = Array.from({ length: 76 }, (_, i) => clock(300 + i * 15));
  if (when.time && !times.includes(when.time)) times.push(when.time);
  const past = when.day && (when.time || optional) && (() => { const at = localInstant(when.day, when.time || "23:59"); return "at" in at && new Date(at.at) < new Date(); })();
  return <>
    <div className="cal-when">
      <div className="field"><label htmlFor={`${id}-d`}>תאריך</label><input id={`${id}-d`} type="date" className="input" required disabled={disabled} value={when.day} onChange={(e) => set({ ...when, day: e.target.value })} aria-describedby={`${id}-h`} /></div>
      <div className="field"><label htmlFor={`${id}-t`}>שעה</label><select id={`${id}-t`} className="select num" required={!optional} disabled={disabled} value={when.time} onChange={(e) => set({ ...when, time: e.target.value })}>
        {(optional || !when.time) && <option value="">{optional ? "בלי שעה" : "בחירה"}</option>}{times.sort().map((t) => <option key={t}>{t}</option>)}</select></div>
    </div>
    <p className="hint cal-when__h" id={`${id}-h`}>{long(when.day)}{when.time && <>, <bdi className="num">{validLength(when.minutes) ? span(minuteOf(when.time), when.minutes) : when.time}</bdi></>}{past && <b> · המועד הזה כבר עבר. צריך לבחור מועד מעכשיו והלאה.</b>}</p>
    <LengthField id={id} minutes={when.minutes} lengths={rules.lengths} set={(minutes) => set({ ...when, minutes })} disabled={disabled} />
  </>;
}

function KindField({ id, kind, set, disabled }: { id: string; kind: Kind; set: (k: Kind) => void; disabled: boolean }) {
  return <fieldset className="field"><legend className="label">איך האימון נעשה</legend><div className="choices">
    {([["coach", WAY.frontal], ["self", WAY.online]] as const).map(([value, text]) => <label key={value} className="choice"><input type="radio" name={id} checked={kind === value} disabled={disabled} onChange={() => set(value)} /><span>{text}</span></label>)}</div>
    <span className="hint">{kind === "coach" ? "תופס זמן ביומן שלך." : "היא עושה אותו בעצמה, והוא לא תופס זמן שלך. אפשר בלי שעה."}</span></fieldset>;
}

/** What somebody will do in the group: a workout of a program, written as program and workout, or "" for none. */
const planOf = (o: Joiner) => { const p = o.programs[0]; return p?.workouts.length ? `${p.id}:${following(p.workouts, p.last?.key)}` : ""; };
type Picks = Record<string, string>;
const joinings = (options: Joiner[], picks: Picks, requests: (rel: string) => string): Joining[] => options.filter((o) => o.rel in picks).map((o) => {
  const [assignmentId, workoutKey] = picks[o.rel] ? [picks[o.rel].slice(0, 36), picks[o.rel].slice(37)] : [null, null];
  return { rel: o.rel, assignmentId, workoutKey, requestId: requests(o.rel) };
});
/** The same request id for the same person until the request went through. */
function useRequests() {
  const [ids, setIds] = useState<Record<string, string>>({});
  return { of: (rel: string) => ids[rel] ?? rel, need: (rel: string) => setIds((x) => x[rel] ? x : { ...x, [rel]: crypto.randomUUID() }), reset: () => setIds({}) };
}

/** Several people at once: everyone who is marked, each with the workout that comes next in her program. */
function Joiners({ id, options, picks, set, need, room, disabled }: { id: string; options: Joiner[]; picks: Picks; set: (p: Picks) => void; need: (rel: string) => void; room: number | null; disabled: boolean }) {
  const [q, setQ] = useState("");
  const shown = q.trim() ? options.filter((o) => o.name.toLowerCase().includes(q.trim().toLowerCase())) : options;
  const chosen = options.filter((o) => o.rel in picks), over = room !== null && chosen.length > room;
  return <>
    {options.length > 7 && <div className="field"><label htmlFor={`${id}-q`}>חיפוש לפי שם</label><input id={`${id}-q`} type="search" className="input" autoComplete="off" maxLength={100} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} /></div>}
    <ul className="cal-pick">{shown.map((o) => { const on = o.rel in picks;
      return <li key={o.rel}><label><input type="checkbox" checked={on} disabled={disabled} onChange={() => { need(o.rel); const next = { ...picks }; if (on) delete next[o.rel]; else next[o.rel] = planOf(o); set(next); }} /><bdi>{o.name}</bdi></label>
        {on && o.programs.length > 0 && <select className="select" aria-label={`האימון של ${o.name}`} disabled={disabled} value={picks[o.rel]} onChange={(e) => set({ ...picks, [o.rel]: e.target.value })}>
          {o.programs.flatMap((p) => p.workouts.map((w) => <option key={p.id + w.key} value={`${p.id}:${w.key}`}>{o.programs.length > 1 ? `${p.name} · ${w.name}` : w.name}</option>))}<option value="">בלי תוכנית</option></select>}</li>; })}</ul>
    {!shown.length && <p className="meta">לא נמצאה מתאמנת בשם הזה.</p>}
    <p className={over ? "banner banner--warn" : "meta"} role="status">{over ? `סימנת ${chosen.length}, ונשארו ${room} מקומות.` : chosen.length ? `סימנת ${chosen.length}${room !== null ? ` מתוך ${room} מקומות` : ""}` : ""}</p>
  </>;
}

export function NewPanel({ draft, rules, close, done }: { draft: Draft; rules: Rules; today: string; close: () => void; done: Done }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [group, setGroup] = useState(false), [label, setLabel] = useState("");
  const [q, setQ] = useState(""), [list, setList] = useState<Person[] | null>(null), [failed, setFailed] = useState("");
  const [person, setPerson] = useState<Person | null>(null), [program, setProgram] = useState(""), [key, setKey] = useState("");
  const [kind, setKind] = useState<Kind>(draft.kind ?? "coach"), [weeks, setWeeks] = useState(1);
  const [when, setWhen] = useState<When>({ day: draft.day, time: draft.start === undefined ? "" : clock(draft.start), minutes: draft.minutes ?? rules.minutes });
  const { pending, no, send, clear } = useSend(close, done);
  const [options, setOptions] = useState<Joiner[] | null>(null), [picks, setPicks] = useState<Picks>({}), requests = useRequests();
  const byHand = useRef(false), [signUp, setSignUp] = useState<SignUp>(rules.last), room = signUp.capacity ?? rules.capacity;

  const choose = useCallback((p: Person) => {
    // The program that holds the wanted workout, or else the newest one, at the workout that comes next.
    const own = p.programs.find((x) => x.workouts.some((w) => w.key === draft.key)) ?? p.programs[0];
    // Without a program there is only a workout with the coach.
    const next = own ? draft.kind ?? "coach" : "coach";
    setPerson(p); setProgram(own?.id ?? ""); setKind(next);
    setKey(draft.free ? "" : own?.workouts.some((w) => w.key === draft.key) ? draft.key! : following(own?.workouts ?? [], own?.last?.key));
    setWhen((w) => ({ ...w, time: w.time || (next === "coach" ? own?.last?.time ?? p.lastTime ?? "" : "") }));
  }, [draft]);
  useEffect(() => {
    let on = true;
    const timer = setTimeout(async () => {
      const r = await attempt(() => people(q, q ? null : draft.rel));
      if (!on) return;
      if (!r.ok) return setFailed(r.message);
      setFailed(""); setList(r.data);
      if (draft.rel && !q && r.data[0]?.rel === draft.rel) choose(r.data[0]);
    }, q ? 250 : 0);
    return () => { on = false; clearTimeout(timer); };
  }, [q, draft.rel, choose]);

  // The list disappears with the choice, so the focus goes on to what comes next.
  useEffect(() => { if (person && byHand.current) { byHand.current = false; document.getElementById("nw-d")?.focus(); } }, [person]);
  // Who may join depends on the day.
  const day = /^\d{4}-\d\d-\d\d$/.test(when.day) ? when.day : null;
  useEffect(() => {
    if (!group || !day) return;
    let on = true;
    void attempt(() => joiners(day, "12:00")).then((r) => { if (on) { if (r.ok) setOptions(r.data); else setFailed(r.message); } });
    return () => { on = false; };
  }, [group, day]);

  const chosen = person?.programs.find((p) => p.id === program), free = !chosen || !key, coach = free ? "coach" as const : kind;
  const joining = joinings(options ?? [], picks, requests.of);
  const book = (at = when, force = 0) => {
    if (group) return send(() => bookGroup({ requestId, label, date: at.day, time: at.time, minutes: at.minutes, people: joining, signUp, force }), `נקבע: ${label.trim()}, ${short(at.day)}, ${at.time}${joining.length ? `, ${joining.length === 1 ? "משתתפת אחת" : `${joining.length} משתתפות`}` : ""}`);
    if (!person) return;
    const name = free ? "אימון פרונטלי" : chosen.workouts.find((w) => w.key === key)?.name ?? "";
    send(() => bookWorkout({ requestId, rel: person.rel, assignmentId: free ? null : chosen.id, workoutKey: free ? null : key, date: at.day, time: at.time || null, kind: coach, minutes: at.minutes, weeks, force: force > 0 }),
      weeks > 1 ? `נקבעו ${weeks} אימונים: ${person.name}, ${name}` : `נקבע: ${person.name}, ${name}, ${short(at.day)}${at.time ? `, ${at.time}` : ""}`);
  };
  return <Frame title={coach === "self" && !group ? "אימון אונליין" : "אימון פרונטלי"} close={close}>
    <form className="stack" aria-label="אימון חדש" onChange={() => { if (no) clear(); }} onSubmit={(e) => { e.preventDefault(); book(); }}>
      <fieldset className="field"><legend className="sr-only">למי האימון</legend><div className="choices">{([[false, "למתאמנת"], [true, "לקבוצה"]] as const).map(([value, text]) =>
        <label className="choice" key={text}><input type="radio" name="nw-type" checked={group === value} disabled={pending} onChange={() => setGroup(value)} /><span>{text}</span></label>)}</div></fieldset>
      {group ? <div className="field"><label htmlFor="nw-label">שם הקבוצה</label><input id="nw-label" className="input" required maxLength={160} value={label} disabled={pending} onChange={(e) => setLabel(e.target.value)} /></div>
        : person ? <div className="cal-who"><b><bdi>{person.name}</bdi></b><button type="button" className="btn btn--sm btn--ghost" disabled={pending} onClick={() => { setPerson(null); clear(); }}>החלפה</button></div>
        : <div className="field"><label htmlFor="nw-q">חיפוש לפי שם</label><input id="nw-q" type="search" className="input" autoComplete="off" maxLength={100} value={q} onChange={(e) => setQ(e.target.value)} />
          {failed && <p className="banner banner--urgent" role="alert">{failed}</p>}
          <fieldset className="cal-people"><legend className="sr-only">עם מי</legend>{list?.map((p) => <label key={p.rel}><input type="radio" name="nw-who" required checked={false} onChange={() => { byHand.current = true; choose(p); }} /><bdi>{p.name}</bdi></label>)}</fieldset>
          <span className="meta" role="status">{!list ? failed ? "" : "טוענת…" : !list.length ? "לא נמצאה מתאמנת בשם הזה." : list.length === 25 ? "מוצגות 25 הראשונות. אפשר לחפש לפי שם." : ""}</span></div>}
      {(group || person) && <WhenFields id="nw" when={when} set={(w) => { setWhen(w); clear(); }} rules={rules} optional={!group && coach === "self"} disabled={pending} />}
      {!group && person && !person.programs.length && <p className="meta">אין לה תוכנית, ולכן האימון יופיע בשם ״אימון פרונטלי״. <Link href={`/coach/clients/${person.rel}?tab=training`}>לשיוך תוכנית</Link></p>}
      {!group && person && person.programs.length > 0 && <>
        {person.programs.length > 1 && <div className="field"><label htmlFor="nw-p">תוכנית</label><select id="nw-p" className="select" value={program} disabled={pending} onChange={(e) => { const next = person.programs.find((p) => p.id === e.target.value); setProgram(e.target.value); setKey(following(next?.workouts ?? [], next?.last?.key)); }}>{person.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
        <div className="field"><label htmlFor="nw-k">אימון</label><select id="nw-k" className="select" value={key} disabled={pending} onChange={(e) => setKey(e.target.value)}>{chosen?.workouts.map((w) => <option key={w.key} value={w.key}>{w.name}</option>)}<option value="">אימון פרונטלי, בלי תוכנית</option></select></div>
        </>}
      {!group && person && <div className="field"><label htmlFor="nw-w">חזרה</label><select id="nw-w" className="select" value={weeks} disabled={pending} onChange={(e) => setWeeks(Number(e.target.value))}>
        <option value={1}>פעם אחת</option>{[2, 4, 6, 8, 12].map((n) => <option key={n} value={n}>כל שבוע, {n} שבועות</option>)}</select></div>}
      {(group || (person && coach === "coach")) && <ClosedNote rules={rules} day={when.day} weeks={group ? 1 : weeks} />}
      {group && <SignUpFields id="nw" value={signUp} set={(v) => { setSignUp(v); clear(); }} general={rules.capacity} disabled={pending} />}
      {group && <fieldset className="field cal-join"><legend className="label">מי משתתפת</legend>
        {options?.length ? <Joiners id="nw-j" options={options} picks={picks} set={(p) => { setPicks(p); clear(); }} need={requests.need} room={room} disabled={pending} />
          : <p className="meta" role="status">{failed || (options ? "אין מתאמנות עם מסלול קבוצתי פעיל בתאריך הזה." : "טוענת…")}</p>}
        <span className="hint">אפשר גם להוסיף אחר כך, בלחיצה על האימון בלוח.</span></fieldset>}
      <Refused no={no} pending={pending} take={weeks > 1 ? undefined : (next) => { const at = { ...when, day: next.date, time: next.time }; setWhen(at); book(at); }} anyway={() => book(when, no && "force" in no ? no.force ?? 1 : 1)} />
      <div className="cal-acts"><button className="btn btn--primary" disabled={pending || (!group && !person && !list && !failed) || (group && room !== null && joining.length > room)} data-needs={!group && !person && !list?.length ? "nw-q" : undefined}>{pending ? "קובעת…" : "קביעת האימון"}</button></div>
    </form>
  </Frame>;
}

export function ItemPanel({ e, rules, today, close, done, again }: { e: Entry; rules: Rules; today: string; close: () => void; done: Done; again: (draft: Draft) => void }) {
  const [mode, setMode] = useState<"view" | "change" | "cancel">("view");
  const [scope, setScope] = useState<Scope>("one"), [kind, setKind] = useState<Kind>(e.kind);
  const [when, setWhen] = useState<When>({ day: e.day, time: e.hasTime ? clock(e.start) : "", minutes: e.minutes });
  const { pending, no, send, clear } = useSend(close, done);
  const change = (at = when, force = false) => send(() => changeWorkout({ id: e.id, revision: e.revision, scope, date: at.day, time: at.time || null, kind, minutes: at.minutes, force }), `${e.name}: ${short(at.day)}${at.time ? `, ${at.time}` : ""}`);
  const cancel = () => send(() => cancelWorkout(e.id, e.revision, scope), scope === "one" ? `האימון של ${e.name} בוטל` : `האימונים של ${e.name} בוטלו`);
  const answer = (approve: boolean, force = false) => send(() => answerMove(e.id, e.revision, approve, force), approve ? `המועד החדש של ${e.name} אושר` : `האימון של ${e.name} חזר למועד הקודם`);
  // The mark is about this time only. It can be corrected afterwards, and taken back.
  const said = e.state === "completed" ? true : e.state === "missed" ? false : null;
  const mark = (did: boolean | null) => send(() => markWorkouts([e], did), did === null ? "הסימון הוסר" : `${e.name}: ${did ? "התקיים" : "לא התקיים"}`, () => unmarkWorkouts([{ id: e.id, revision: e.revision + 1 }], said));
  const markable = e.open && e.day <= today && ["planned", "unmarked", "missed", "completed"].includes(e.state);
  const restore = (force = false) => send(() => restoreWorkout(e.id, e.revision, force), `האימון של ${e.name} חזר ליומן`);
  // The next time of the same weekday and hour that is still ahead.
  const next = () => { let day = e.day; while (day <= today) day = addDaysIso(day, 7); return day; };
  const book = <button type="button" className={`btn ${(e.state === "missed" && !e.open) || (e.state === "cancelled" && e.stays) ? "btn--primary" : "btn--quiet"}`} onClick={() => again({ day: next(), start: e.hasTime ? e.start : undefined, rel: e.rel!, key: e.key ?? undefined, free: e.open, kind: e.kind, minutes: e.minutes })}>לקבוע שוב</button>;
  const series = e.series && <fieldset className="field"><legend className="label">האימון חוזר כל שבוע. על מה זה חל?</legend><div className="choices">{scopes.map(([value, text]) => <label className="choice" key={value}><input type="radio" name="it-s" checked={scope === value} disabled={pending} onChange={() => { setScope(value); clear(); }} /><span>{text}</span></label>)}</div>
    {mode === "change" && scope !== "one" && <span className="hint">כולם יזוזו באותו מספר ימים, לשעה שנבחרה.</span>}</fieldset>;
  return <Frame title={<bdi>{e.name}</bdi>} close={close} text={<>{e.workout} · {long(e.day)}{e.hasTime ? <>, <bdi className="num">{span(e.start, e.minutes)}</bdi></> : ", בלי שעה"}</>}>
    {mode === "view" && <>
      {e.was && <div className="banner banner--warn cal-ask"><div className="stack-sm"><b>מחכה לאישור שלך</b><span>המועד הקודם: {short(localDate(e.was))}, <bdi className="num">{formatTime(e.was)}</bdi>. אם לא תאשרי, האימון יחזור אליו.</span>
        <span className="row"><button type="button" className="btn btn--sm btn--primary" disabled={pending} onClick={() => answer(true)}>אישור</button><button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => answer(false)}>לא לאשר</button></span></div></div>}
      <div className="row"><span className={`chip ${states[e.state][1]}`}>{e.open && e.state === "missed" ? "לא התקיים" : states[e.state][0]}</span><span className="chip">{e.kind === "coach" ? WAY.frontal : WAY.online}</span>{e.series && <span className="chip">חוזר כל שבוע</span>}</div>
      {e.state === "cancelled" && e.stays && <p className="meta">{e.stays}</p>}
      <Refused no={no} pending={pending} anyway={() => e.was ? answer(false, true) : restore(true)} text={e.was ? "להחזיר בכל זאת" : undefined} />
      {markable && <fieldset className="field"><legend className="label">האימון התקיים?</legend><div className="cal-acts">
        <button type="button" className={`btn ${said === null ? "btn--primary" : "btn--quiet"}`} aria-pressed={said === true} disabled={pending} onClick={() => mark(said === true ? null : true)}>{said === true && <Icon name="check" size={18} />}התקיים</button>
        <button type="button" className="btn btn--quiet" aria-pressed={said === false} disabled={pending} onClick={() => mark(said === false ? null : false)}>{said === false && <Icon name="check" size={18} />}לא התקיים</button></div>
        <span className="hint">{said === null ? "אימון שהתקיים נספר כמו כל אימון איתך." : "לחיצה נוספת מסירה את הסימון."}</span></fieldset>}
      <div className="cal-acts">
        {e.state === "planned" && <button type="button" className={`btn ${e.was || markable ? "btn--quiet" : "btn--primary"}`} onClick={() => setMode("change")}>{e.was ? "בחירת מועד אחר" : "הזזה או שינוי"}</button>}
        {e.record && <Link className="btn btn--primary" href={e.record}>מה בוצע</Link>}
        {e.state === "cancelled" && !e.stays && <button type="button" className="btn btn--primary" disabled={pending} onClick={() => restore()}>{pending ? "מחזירה…" : "החזרת האימון"}</button>}
        {["missed", "unmarked", "completed", "partial", "cancelled"].includes(e.state) && book}
        {e.state === "planned" && <button type="button" className="btn btn--quiet" disabled={pending} onClick={() => e.series ? setMode("cancel") : cancel()}>{pending ? "מבטלת…" : "ביטול האימון"}</button>}
      </div>
      <div className="cal-links"><Link href={`/coach/clients/${e.rel}?tab=training`}>לכרטיס של {e.name}</Link><Link href={`/coach/messages/${e.rel}`}>שליחת הודעה</Link></div>
    </>}
    {mode === "change" && <form className="stack" aria-label="שינוי האימון" onSubmit={(x) => { x.preventDefault(); change(); }}>
      {series}
      <WhenFields id="it" when={when} set={(w) => { setWhen(w); clear(); }} rules={rules} optional={kind === "self"} disabled={pending} />
      {!e.open && <KindField id="it-kind" kind={kind} set={(k) => { setKind(k); clear(); }} disabled={pending} />}
      {kind === "coach" && <ClosedNote rules={rules} day={when.day} />}
      <Refused no={no} pending={pending} take={scope === "one" ? (n) => { const at = { ...when, day: n.date, time: n.time }; setWhen(at); change(at); } : undefined} anyway={() => change(when, true)} />
      <div className="cal-acts"><button className="btn btn--primary" disabled={pending}>{pending ? "שומרת…" : "שמירה"}</button><button type="button" className="btn btn--ghost" disabled={pending} onClick={() => { setMode("view"); clear(); }}>חזרה</button></div>
    </form>}
    {mode === "cancel" && <div className="stack">{series}<Refused no={no} pending={pending} />
      <div className="cal-acts"><button type="button" className="btn btn--danger" disabled={pending} onClick={cancel}>{pending ? "מבטלת…" : scope === "one" ? "ביטול האימון" : "ביטול האימונים"}</button><button type="button" className="btn btn--ghost" disabled={pending} onClick={() => setMode("view")}>להשאיר</button></div></div>}
  </Frame>;
}

export function GroupPanel({ id, e, rules, today, close, done }: { id: string; e?: Entry; rules: Rules; today: string; close: () => void; done: Done }) {
  const [g, setG] = useState<GroupDetails | null | undefined>(), [problem, setProblem] = useState("");
  const [mode, setMode] = useState<"view" | "change" | "signup" | "cancel">("view");
  const [when, setWhen] = useState<When | null>(null), [signUp, setSignUp] = useState<SignUp | null>(null);
  const [picks, setPicks] = useState<Picks>({}), requests = useRequests();
  const [said, setSaid] = useState<{ text: string; undo?: Undo } | null>(null), [retry, setRetry] = useState<(() => void) | null>(null);
  const [no, setNo] = useState<Refusal | null>(null), [pending, start] = useTransition();
  const main = useSend(close, done);
  const load = useCallback(async () => { const r = await attempt(() => groupDetails(id)); if (r.ok) { setG(r.data); setProblem(""); } else setProblem(r.message); }, [id]);
  // Every change of the group or its people arrives here with a new revision or a new number.
  useEffect(() => { void load(); }, [load, e?.revision, e?.people]);

  const inside = (run: () => Promise<Outcome>, text: string, { after, back, again }: { after?: () => void; back?: Undo; again?: () => void } = {}) => { if (pending) return; setNo(null); setSaid(null); setRetry(() => again ?? null); start(async () => {
    const r = await attempt(run);
    if (!r.ok) return setNo(r);
    after?.(); setSaid({ text, undo: back ?? (r.data.undo.length ? () => undoCalendar(r.data.undo) : undefined) }); await load();
  }); };
  const takeBack = () => start(async () => { const r = await attempt(said!.undo!); if (r.ok) { setSaid(null); await load(); } else setNo(r); });
  const joining = joinings(g?.options ?? [], picks, requests.of);
  const add = (force = false) => { if (joining.length) inside(() => joinGroup(id, joining, force), joining.length === 1 ? `${g!.options.find((o) => o.rel === joining[0].rel)?.name} נוספה לאימון.` : `נוספו ${joining.length} משתתפות.`, { after: () => { setPicks({}); requests.reset(); }, again: () => add(true) }); };
  const mark = (list: GroupDetails["people"], did: boolean | null) => inside(() => markWorkouts(list, did), did === null ? "הסימון הוסר." : `${list.length === 1 ? list[0].name : `${list.length} משתתפות`}: ${did ? "התקיים" : "לא התקיים"}.`,
    { back: () => unmarkWorkouts(list.map((x) => ({ id: x.id, revision: x.revision + 1 })), list[0].state === "completed" ? true : list[0].missed ? false : null) });
  if (!g || !e) return <Frame title="אימון קבוצתי" close={close}>{problem ? <><p className="banner banner--urgent" role="alert">{problem}</p><div className="cal-acts"><button type="button" className="btn btn--quiet" onClick={() => void load()}>ניסיון נוסף</button></div></>
    : <p className="muted" role="status">{g === null || (g && !e) ? "האימון הקבוצתי לא נמצא." : "טוענת…"}</p>}</Frame>;

  const at = when ?? { day: e.day, time: clock(e.start), minutes: e.minutes };
  const planned = g.state === "planned", held = g.requests.filter((x) => x.state !== "waiting").length, room = g.capacity === null ? null : Math.max(0, g.capacity - g.people.length - held), full = room === 0;
  const markable = planned && e.day <= today, unmarked = markable ? g.people.filter((x) => x.open && x.state === "planned" && !x.missed) : [];
  const change = (to = at, force = false) => main.send(() => changeGroup({ id, revision: g.revision, date: to.day, time: to.time, minutes: to.minutes, force }), `${g.label}: ${short(to.day)}, ${to.time}`);
  const answer = (x: GroupDetails["requests"][number], approve: boolean) => inside(() => answerRequest(id, x.id, approve), approve ? `${x.name} נוספה לאימון.` : `הבקשה של ${x.name} לא אושרה.`,
    approve ? {} : { back: async () => { const r = await answerRequest(id, x.id, null); return r.ok ? { ok: true, data: null } : r; } });
  const opened = () => inside(() => changeSignUp(id, g.revision, signUp!), "ההרשמה עודכנה.", { after: () => { setMode("view"); setSignUp(null); } });
  const cancel = () => main.send(() => cancelGroup(id, g.revision), `${g.label} בוטל`);
  const everyone = g.people.length === 1 ? "גם האימון של המשתתפת" : `גם האימונים של ${g.people.length} המשתתפות`;
  return <Frame title={<bdi>{g.label}</bdi>} close={close} text={<>אימון קבוצתי · {long(e.day)}, <bdi className="num">{span(e.start, e.minutes)}</bdi>{!planned && <> · <b>בוטל</b></>}</>}>
    {mode === "view" && <>
      <p>משתתפות: <bdi className="num">{g.people.length}{g.capacity !== null && ` מתוך ${g.capacity}`}</bdi></p>
      {g.people.length > 0 && <ul className="cal-members">{g.people.map((x) => <li key={x.id}>
        <span><Link href={`/coach/clients/${x.rel}?tab=training`}><bdi>{x.name}</bdi></Link><span className="meta">{x.workout}{x.missed ? " · לא התקיים" : x.state !== "planned" && ` · ${states[x.state]?.[0] ?? ""}`}</span></span>
        {x.record ? <Link className="btn btn--sm btn--quiet" href={x.record}>מה בוצע<span className="sr-only"> · {x.name}</span></Link>
          : markable && x.open ? <span className="cal-mark" role="group" aria-label={`${x.name}: האימון התקיים?`}>
            <button type="button" className="btn btn--sm btn--quiet" aria-pressed={x.state === "completed"} disabled={pending} onClick={() => mark([x], x.state === "completed" ? null : true)}>היה</button>
            <button type="button" className="btn btn--sm btn--quiet" aria-pressed={x.missed} disabled={pending} onClick={() => mark([x], x.missed ? null : false)}>לא היה</button></span>
          : planned && x.state === "planned" && <button type="button" className="btn btn--sm btn--ghost" disabled={pending} onClick={() => inside(() => leaveGroup(id, x.id), `${x.name} הוסרה מהאימון.`)}>הסרה<span className="sr-only"> · {x.name}</span></button>}</li>)}</ul>}
      {g.requests.length > 0 && <section className="stack-sm" aria-labelledby="gr-q"><h3 id="gr-q">בקשות ורשימת המתנה</h3>
        <ul className="cal-members">{g.requests.map((x) => <li key={x.id}><span><Link href={`/coach/clients/${x.rel}`}><bdi>{x.name}</bdi></Link>
          <span className="meta">{x.state === "asked" ? "ביקשה להצטרף" : x.state === "offered" ? `התפנה לה מקום, שמור עד ${short(localDate(x.until!))}, ${formatTime(x.until!)}` : `ברשימת המתנה, מקום ${g.requests.filter((y) => y.state === "waiting").indexOf(x) + 1}`}</span></span>
          {x.state === "asked" && <span className="cal-mark"><button type="button" className="btn btn--sm btn--primary" disabled={pending} onClick={() => answer(x, true)}>אישור<span className="sr-only"> · {x.name}</span></button>
            <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => answer(x, false)}>לא לאשר<span className="sr-only"> · {x.name}</span></button></span>}</li>)}</ul></section>}
      {planned && g.ahead && <div className="cal-who"><span>הרשמה: <b>{signUps.find(([v]) => v === g.own.signUp)![1]}</b></span><button type="button" className="btn btn--sm btn--quiet" onClick={() => { setSignUp(g.own); setNo(null); setSaid(null); setMode("signup"); }}>הרשמה ומקומות</button></div>}
      {unmarked.length > 1 && <div className="cal-acts"><button type="button" className="btn btn--primary" disabled={pending} onClick={() => mark(unmarked, true)}>האימון התקיים, כולן היו</button></div>}
      {said && <div className="banner banner--ok" role="status"><div>{said.text}</div>{said.undo && <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={takeBack}>החזרה</button>}</div>}
      <Refused no={no} pending={pending} anyway={retry ?? undefined} text="להוסיף בכל זאת" />
      {planned && g.ahead && (full ? <p className="banner banner--info"><Icon name="info" />{held ? "אין מקום פנוי. חלק מהמקומות שמורים לבקשות." : "הקבוצה מלאה."}</p>
        : g.options.length ? <form className="cal-join" aria-label="הוספת משתתפות" onSubmit={(x) => { x.preventDefault(); add(); }}>
          <fieldset className="cal-join"><legend className="label">הוספת משתתפות</legend><Joiners id="gr" options={g.options} picks={picks} set={(p) => { setPicks(p); setNo(null); setSaid(null); }} need={requests.need} room={room} disabled={pending} /></fieldset>
          <button className="btn btn--quiet" disabled={pending || !joining.length || (room !== null && joining.length > room)}><Icon name="plus" />{pending ? "רגע…" : joining.length > 1 ? `הוספת ${joining.length} משתתפות` : "הוספה"}</button></form>
        : <p className="muted">{g.people.length ? "אין עוד מתאמנות עם מסלול קבוצתי פעיל במועד הזה." : "כדי להוסיף משתתפות צריך מתאמנת עם מסלול קבוצתי פעיל במועד הזה."}</p>)}
      <Refused no={main.no} pending={main.pending} />
      {planned && !g.started && <div className="cal-acts"><button type="button" className="btn btn--primary" onClick={() => setMode("change")}>הזזה או שינוי</button>
        <button type="button" className="btn btn--quiet" disabled={main.pending} onClick={() => g.people.length ? setMode("cancel") : cancel()}>ביטול האימון</button></div>}
      {!planned && e.stays && <p className="meta">{e.stays}</p>}
    </>}
    {mode === "change" && <form className="stack" aria-label="שינוי האימון" onSubmit={(x) => { x.preventDefault(); change(); }}>
      <WhenFields id="gm" when={at} set={(w) => { setWhen(w); main.clear(); }} rules={rules} disabled={main.pending} />
      <ClosedNote rules={rules} day={at.day} />
      {g.people.length > 0 && <p className="meta">למועד החדש יעברו {everyone}.</p>}
      <Refused no={main.no} pending={main.pending} take={(n) => { const to = { ...at, day: n.date, time: n.time }; setWhen(to); change(to); }} anyway={() => change(at, true)} />
      <div className="cal-acts"><button className="btn btn--primary" disabled={main.pending}>{main.pending ? "שומרת…" : "שמירה"}</button><button type="button" className="btn btn--ghost" disabled={main.pending} onClick={() => { setMode("view"); main.clear(); }}>חזרה</button></div></form>}
    {mode === "signup" && signUp && <form className="stack" aria-label="הרשמה ומקומות" onSubmit={(x) => { x.preventDefault(); opened(); }}>
      <SignUpFields id="gs" value={signUp} set={(v) => { setSignUp(v); setNo(null); }} general={g.capacity} disabled={pending} />
      {!signUp.signUp && g.requests.length > 0 && <p className="meta">מי שכבר ברשימה נשארת בה, ולא יוצע לה מקום עד שההרשמה תיפתח שוב.</p>}
      <Refused no={no} pending={pending} />
      <div className="cal-acts"><button className="btn btn--primary" disabled={pending}>{pending ? "שומרת…" : "שמירה"}</button><button type="button" className="btn btn--ghost" disabled={pending} onClick={() => { setMode("view"); setNo(null); }}>חזרה</button></div></form>}
    {mode === "cancel" && <div className="stack"><p>יבוטלו {everyone}.</p><Refused no={main.no} pending={main.pending} />
      <div className="cal-acts"><button type="button" className="btn btn--danger" disabled={main.pending} onClick={cancel}>{main.pending ? "מבטלת…" : "כן, לבטל"}</button><button type="button" className="btn btn--ghost" onClick={() => setMode("view")}>להשאיר</button></div></div>}
  </Frame>;
}
