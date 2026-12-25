"use client";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Icon } from "@/components/ui/icons";
import { attempt } from "@/lib/attempt";
import { clock, following, lengths, lengthText, minuteOf, span, type Kind } from "@/lib/calendar";
import { addDaysIso, formatDate, localInstant } from "@/lib/dates";
import { bookGroup, bookWorkout, cancelGroup, cancelWorkout, changeGroup, changeWorkout, groupDetails, joinGroup, leaveGroup, people, restoreWorkout, undoCalendar, type Busy, type Outcome, type Scope, type UndoRow } from "./actions";
import type { Entry, GroupDetails, Person, Rules } from "./data";

export type Ask = { title: string; text: string; choices: { text: string; run: () => void }[]; no: string };
/** What is known before the panel opens. */
export type Draft = { day: string; start?: number; rel?: string; key?: string; kind?: Kind; minutes?: number };
type Done = (text: string, r: Extract<Outcome, { ok: true }>) => void;
type Refusal = Exclude<Outcome, { ok: true }>;

const long = (day: string) => /^\d{4}-\d\d-\d\d$/.test(day) ? formatDate(day + "T12:00:00Z") : "";
const short = (day: string) => formatDate(day + "T12:00:00Z", { weekday: "long", day: "numeric", month: "numeric" });
const states: Record<string, [string, string]> = { planned: ["מתוכנן", "chip--schedule"], in_progress: ["בביצוע", "chip--now"], completed: ["בוצע", "chip--ok"], partial: ["בוצע חלקית", "chip--progress"], missed: ["לא בוצע", "chip--warn"], cancelled: ["בוטל", ""] };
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
  const send = (run: () => Promise<Outcome>, text: string) => { if (pending) return; setNo(null); start(async () => {
    const r = await attempt(run);
    if (!r.ok) return setNo(r);
    close(); done(text, r);
  }); };
  return { pending, no, send, clear: () => setNo(null) };
}

function Refused({ no, pending, take, anyway }: { no: Refusal | null; pending: boolean; take?: (next: NonNullable<Busy["next"]>) => void; anyway?: () => void }) {
  if (!no) return null;
  if (no.code !== "busy" || !anyway) return <p className="banner banner--urgent" role="alert">{no.message}</p>;
  const next = "next" in no ? no.next : null;
  return <div className="banner banner--warn" role="alert"><div className="stack-sm"><span>{no.message}{next && take && <> הזמן הפנוי הבא: <bdi className="num">{next.time}</bdi>.</>}</span>
    <span className="row">{next && take && <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => take(next)}>לקבוע ב־{next.time}</button>}
      <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={anyway}>לקבוע בכל זאת</button></span></div></div>;
}

type When = { day: string; time: string; minutes: number };
/** A closed day binds trainees, not the coach. She is told, and goes on. */
function ClosedNote({ rules, day, weeks = 1 }: { rules: Rules; day: string; weeks?: number }) {
  const n = day ? Array.from({ length: weeks }, (_, i) => addDaysIso(day, i * 7)).filter((d) => rules.closed.includes(d)).length : 0;
  return n > 0 && <p className="meta">{weeks === 1 ? "היום הזה מסומן כיום סגור. אפשר לקבוע בו." : `${n === 1 ? "אחד המועדים הוא ביום סגור" : `${n} מהמועדים הם בימים סגורים`}. אפשר לקבוע גם בהם.`}</p>;
}

function WhenFields({ id, when, set, optional, disabled }: { id: string; when: When; set: (w: When) => void; optional?: boolean; disabled: boolean }) {
  const times = Array.from({ length: 76 }, (_, i) => clock(300 + i * 15));
  if (when.time && !times.includes(when.time)) times.push(when.time);
  const past = when.day && (when.time || optional) && (() => { const at = localInstant(when.day, when.time || "23:59"); return "at" in at && new Date(at.at) < new Date(); })();
  return <>
    <div className="cal-when">
      <div className="field"><label htmlFor={`${id}-d`}>תאריך</label><input id={`${id}-d`} type="date" className="input" required disabled={disabled} value={when.day} onChange={(e) => set({ ...when, day: e.target.value })} aria-describedby={`${id}-h`} /></div>
      <div className="field"><label htmlFor={`${id}-t`}>שעה</label><select id={`${id}-t`} className="select num" required={!optional} disabled={disabled} value={when.time} onChange={(e) => set({ ...when, time: e.target.value })}>
        {(optional || !when.time) && <option value="">{optional ? "בלי שעה" : "בחירה"}</option>}{times.sort().map((t) => <option key={t}>{t}</option>)}</select></div>
      <div className="field"><label htmlFor={`${id}-m`}>משך</label><select id={`${id}-m`} className="select" disabled={disabled} value={when.minutes} onChange={(e) => set({ ...when, minutes: Number(e.target.value) })}>
        {[...new Set([...lengths, when.minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{lengthText(m)}</option>)}</select></div>
    </div>
    <p className="hint cal-when__h" id={`${id}-h`}>{long(when.day)}{when.time && <>, <bdi className="num">{span(minuteOf(when.time), when.minutes)}</bdi></>}{past && <b> · המועד הזה כבר עבר. צריך לבחור מועד מעכשיו והלאה.</b>}</p>
  </>;
}

function KindField({ id, kind, set, disabled }: { id: string; kind: Kind; set: (k: Kind) => void; disabled: boolean }) {
  return <fieldset className="field"><legend className="label">איך האימון נעשה</legend><div className="choices">
    {([["coach", "עם אור"], ["self", "אימון עצמאי"]] as const).map(([value, text]) => <label key={value} className="choice"><input type="radio" name={id} checked={kind === value} disabled={disabled} onChange={() => set(value)} /><span>{text}</span></label>)}</div>
    <span className="hint">{kind === "coach" ? "תופס זמן ביומן שלך." : "היא עושה אותו בעצמה, והוא לא תופס זמן שלך. אפשר בלי שעה."}</span></fieldset>;
}

export function NewPanel({ draft, rules, close, done }: { draft: Draft; rules: Rules; today: string; close: () => void; done: Done }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [group, setGroup] = useState(false), [label, setLabel] = useState("");
  const [q, setQ] = useState(""), [list, setList] = useState<Person[] | null>(null), [failed, setFailed] = useState("");
  const [person, setPerson] = useState<Person | null>(null), [program, setProgram] = useState(""), [key, setKey] = useState("");
  const [kind, setKind] = useState<Kind>(draft.kind ?? "coach"), [weeks, setWeeks] = useState(1);
  const [when, setWhen] = useState<When>({ day: draft.day, time: draft.start === undefined ? "" : clock(draft.start), minutes: draft.minutes ?? rules.minutes });
  const { pending, no, send, clear } = useSend(close, done);

  const choose = useCallback((p: Person) => {
    // The program that holds the wanted workout, or else the newest one, at the workout that comes next.
    const own = p.programs.find((x) => x.workouts.some((w) => w.key === draft.key)) ?? p.programs[0];
    const next = draft.kind ?? p.kind;
    setPerson(p); setProgram(own?.id ?? ""); setKind(next);
    setKey(own?.workouts.some((w) => w.key === draft.key) ? draft.key! : following(own?.workouts ?? [], own?.last?.key));
    setWhen((w) => ({ ...w, time: w.time || (next === "coach" ? own?.last?.time ?? "" : "") }));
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

  const chosen = person?.programs.find((p) => p.id === program);
  const book = (at = when, force = false) => {
    if (group) return send(() => bookGroup({ requestId, label, date: at.day, time: at.time, minutes: at.minutes, force }), `נקבע: ${label.trim()}, ${short(at.day)}, ${at.time}`);
    if (!person || !chosen) return;
    const name = chosen.workouts.find((w) => w.key === key)?.name ?? "";
    send(() => bookWorkout({ requestId, assignmentId: chosen.id, workoutKey: key, date: at.day, time: at.time || null, kind, minutes: at.minutes, weeks, force }),
      weeks > 1 ? `נקבעו ${weeks} אימונים: ${person.name}, ${name}` : `נקבע: ${person.name}, ${name}, ${short(at.day)}${at.time ? `, ${at.time}` : ""}`);
  };
  return <Frame title="אימון חדש" close={close}>
    <form className="stack" aria-label="אימון חדש" onChange={() => { if (no) clear(); }} onSubmit={(e) => { e.preventDefault(); book(); }}>
      <fieldset className="field"><legend className="sr-only">למי האימון</legend><div className="choices">{([[false, "למתאמנת"], [true, "לקבוצה"]] as const).map(([value, text]) =>
        <label className="choice" key={text}><input type="radio" name="nw-type" checked={group === value} disabled={pending} onChange={() => setGroup(value)} /><span>{text}</span></label>)}</div></fieldset>
      {group ? <div className="field"><label htmlFor="nw-label">שם הקבוצה</label><input id="nw-label" className="input" required maxLength={160} value={label} disabled={pending} onChange={(e) => setLabel(e.target.value)} />
        <span className="hint">אחרי הקביעה לוחצים על האימון בלוח ומוסיפים משתתפות. כל אחת עושה אימון מהתוכנית שלה.</span></div>
        : person ? <div className="cal-who"><b><bdi>{person.name}</bdi></b><button type="button" className="btn btn--sm btn--ghost" disabled={pending} onClick={() => { setPerson(null); clear(); }}>החלפה</button></div>
        : <div className="field"><label htmlFor="nw-q">חיפוש לפי שם</label><input id="nw-q" type="search" className="input" autoComplete="off" maxLength={100} value={q} onChange={(e) => setQ(e.target.value)} />
          {failed && <p className="banner banner--urgent" role="alert">{failed}</p>}
          <fieldset className="cal-people"><legend className="sr-only">עם מי</legend>{list?.map((p) => <label key={p.rel}><input type="radio" name="nw-who" required checked={false} onChange={() => choose(p)} /><bdi>{p.name}</bdi>{!p.programs.length && <span className="meta">בלי תוכנית</span>}</label>)}</fieldset>
          <span className="meta" role="status">{!list ? failed ? "" : "טוענת…" : !list.length ? "לא נמצאה מתאמנת בשם הזה." : list.length === 25 ? "מוצגות 25 הראשונות. אפשר לחפש לפי שם." : ""}</span></div>}
      {!group && person && !person.programs.length && <p className="banner banner--info"><Icon name="info" /><span>ל<bdi>{person.name}</bdi> אין תוכנית פעילה, ולכן עוד אין אימון לקבוע. <Link href={`/coach/clients/${person.rel}?tab=training`}>לשיוך תוכנית</Link></span></p>}
      {!group && chosen && <>
        {person!.programs.length > 1 && <div className="field"><label htmlFor="nw-p">תוכנית</label><select id="nw-p" className="select" value={program} disabled={pending} onChange={(e) => { const next = person!.programs.find((p) => p.id === e.target.value); setProgram(e.target.value); setKey(following(next?.workouts ?? [], next?.last?.key)); }}>{person!.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
        <div className="field"><label htmlFor="nw-k">אימון</label><select id="nw-k" className="select" required value={key} disabled={pending} onChange={(e) => setKey(e.target.value)}>{chosen.workouts.map((w) => <option key={w.key} value={w.key}>{w.name}</option>)}</select></div>
        <KindField id="nw-kind" kind={kind} set={setKind} disabled={pending} /></>}
      {(group || chosen) && <WhenFields id="nw" when={when} set={(w) => { setWhen(w); clear(); }} optional={!group && kind === "self"} disabled={pending} />}
      {!group && chosen && <div className="field"><label htmlFor="nw-w">חזרה</label><select id="nw-w" className="select" value={weeks} disabled={pending} onChange={(e) => setWeeks(Number(e.target.value))}>
        <option value={1}>פעם אחת</option>{[2, 4, 6, 8, 12].map((n) => <option key={n} value={n}>כל שבוע, {n} שבועות</option>)}</select></div>}
      {(group || (chosen && kind === "coach")) && <ClosedNote rules={rules} day={when.day} weeks={group ? 1 : weeks} />}
      <Refused no={no} pending={pending} take={weeks > 1 ? undefined : (next) => { const at = { ...when, day: next.date, time: next.time }; setWhen(at); book(at); }} anyway={() => book(when, true)} />
      {(group || !person || chosen) && <div className="cal-acts"><button className="btn btn--primary" disabled={pending} data-needs={!group && !person && !list?.length ? "nw-q" : undefined}>{pending ? "קובעת…" : "קביעת האימון"}</button></div>}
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
  const restore = (force = false) => send(() => restoreWorkout(e.id, e.revision, force), `האימון של ${e.name} חזר ליומן`);
  // The next time of the same weekday and hour that is still ahead.
  const next = () => { let day = e.day; while (day <= today) day = addDaysIso(day, 7); return day; };
  const book = <button type="button" className={`btn ${e.state === "missed" || (e.state === "cancelled" && e.stays) ? "btn--primary" : "btn--quiet"}`} onClick={() => again({ day: next(), start: e.hasTime ? e.start : undefined, rel: e.rel!, key: e.key!, kind: e.kind, minutes: e.minutes })}>לקבוע שוב</button>;
  const series = e.series && <fieldset className="field"><legend className="label">האימון חוזר כל שבוע. על מה זה חל?</legend><div className="choices">{scopes.map(([value, text]) => <label className="choice" key={value}><input type="radio" name="it-s" checked={scope === value} disabled={pending} onChange={() => { setScope(value); clear(); }} /><span>{text}</span></label>)}</div>
    {mode === "change" && scope !== "one" && <span className="hint">כולם יזוזו באותו מספר ימים, לשעה שנבחרה.</span>}</fieldset>;
  return <Frame title={<bdi>{e.name}</bdi>} close={close} text={<>{e.workout} · {long(e.day)}{e.hasTime ? <>, <bdi className="num">{span(e.start, e.minutes)}</bdi></> : ", בלי שעה"}</>}>
    {mode === "view" && <>
      <div className="row"><span className={`chip ${states[e.state][1]}`}>{states[e.state][0]}</span><span className="chip">{e.kind === "coach" ? "עם אור" : "אימון עצמאי"}</span>{e.series && <span className="chip">חוזר כל שבוע</span>}</div>
      {e.state === "cancelled" && e.stays && <p className="meta">{e.stays}</p>}
      <Refused no={no} pending={pending} anyway={() => restore(true)} />
      <div className="cal-acts">
        {e.state === "planned" && <button type="button" className="btn btn--primary" onClick={() => setMode("change")}>הזזה או שינוי</button>}
        {e.record && <Link className="btn btn--primary" href={e.record}>מה בוצע</Link>}
        {e.state === "cancelled" && !e.stays && <button type="button" className="btn btn--primary" disabled={pending} onClick={() => restore()}>{pending ? "מחזירה…" : "החזרת האימון"}</button>}
        {["missed", "completed", "partial", "cancelled"].includes(e.state) && book}
        {e.state === "planned" && <button type="button" className="btn btn--quiet" disabled={pending} onClick={() => e.series ? setMode("cancel") : cancel()}>{pending ? "מבטלת…" : "ביטול האימון"}</button>}
      </div>
      <div className="cal-links"><Link href={`/coach/clients/${e.rel}?tab=training`}>לכרטיס של {e.name}</Link><Link href={`/coach/messages/${e.rel}`}>שליחת הודעה</Link></div>
    </>}
    {mode === "change" && <form className="stack" aria-label="שינוי האימון" onSubmit={(x) => { x.preventDefault(); change(); }}>
      {series}
      <WhenFields id="it" when={when} set={(w) => { setWhen(w); clear(); }} optional={kind === "self"} disabled={pending} />
      <KindField id="it-kind" kind={kind} set={(k) => { setKind(k); clear(); }} disabled={pending} />
      {kind === "coach" && <ClosedNote rules={rules} day={when.day} />}
      <Refused no={no} pending={pending} take={scope === "one" ? (n) => { const at = { ...when, day: n.date, time: n.time }; setWhen(at); change(at); } : undefined} anyway={() => change(when, true)} />
      <div className="cal-acts"><button className="btn btn--primary" disabled={pending}>{pending ? "שומרת…" : "שמירה"}</button><button type="button" className="btn btn--ghost" disabled={pending} onClick={() => { setMode("view"); clear(); }}>חזרה</button></div>
    </form>}
    {mode === "cancel" && <div className="stack">{series}<Refused no={no} pending={pending} />
      <div className="cal-acts"><button type="button" className="btn btn--danger" disabled={pending} onClick={cancel}>{pending ? "מבטלת…" : scope === "one" ? "ביטול האימון" : "ביטול האימונים"}</button><button type="button" className="btn btn--ghost" disabled={pending} onClick={() => setMode("view")}>להשאיר</button></div></div>}
  </Frame>;
}

export function GroupPanel({ id, e, rules, close, done }: { id: string; e?: Entry; rules: Rules; today: string; close: () => void; done: Done }) {
  const [g, setG] = useState<GroupDetails | null | undefined>(), [problem, setProblem] = useState("");
  const [mode, setMode] = useState<"view" | "change" | "cancel">("view");
  const [when, setWhen] = useState<When | null>(null);
  const [who, setWho] = useState(""), [key, setKey] = useState(""), [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [said, setSaid] = useState<{ text: string; undo?: UndoRow[] } | null>(null);
  const [no, setNo] = useState<Refusal | null>(null), [pending, start] = useTransition();
  const main = useSend(close, done);
  const load = useCallback(async () => { const r = await attempt(() => groupDetails(id)); if (r.ok) { setG(r.data); setProblem(""); } else setProblem(r.message); }, [id]);
  // Every change of the group or its people arrives here with a new revision or a new number.
  useEffect(() => { void load(); }, [load, e?.revision, e?.people]);

  const inside = (run: () => Promise<Outcome>, text: string, after?: () => void) => { if (pending) return; setNo(null); setSaid(null); start(async () => {
    const r = await attempt(run);
    if (!r.ok) return setNo(r);
    after?.(); setSaid({ text, undo: r.data.undo.length ? r.data.undo : undefined }); await load();
  }); };
  const takeBack = () => start(async () => { const r = await attempt(() => undoCalendar(said!.undo!)); if (r.ok) { setSaid(null); await load(); } else setNo(r); });
  const option = g?.options.find((o) => o.assignmentId === who);
  const add = (force = false) => { if (option) inside(() => joinGroup({ requestId, groupId: id, assignmentId: option.assignmentId, workoutKey: key, force }), `${option.name} נוספה לאימון.`, () => { setWho(""); setKey(""); setRequestId(crypto.randomUUID()); }); };
  if (!g || !e) return <Frame title="אימון קבוצתי" close={close}>{problem ? <><p className="banner banner--urgent" role="alert">{problem}</p><div className="cal-acts"><button type="button" className="btn btn--quiet" onClick={() => void load()}>ניסיון נוסף</button></div></>
    : <p className="muted" role="status">{g === null || (g && !e) ? "האימון הקבוצתי לא נמצא." : "טוענת…"}</p>}</Frame>;

  const at = when ?? { day: e.day, time: clock(e.start), minutes: e.minutes };
  const planned = g.state === "planned", full = g.capacity !== null && g.people.length >= g.capacity;
  const change = (to = at, force = false) => main.send(() => changeGroup({ id, revision: g.revision, date: to.day, time: to.time, minutes: to.minutes, force }), `${g.label}: ${short(to.day)}, ${to.time}`);
  const cancel = () => main.send(() => cancelGroup(id, g.revision), `${g.label} בוטל`);
  const everyone = g.people.length === 1 ? "גם האימון של המשתתפת" : `גם האימונים של ${g.people.length} המשתתפות`;
  return <Frame title={<bdi>{g.label}</bdi>} close={close} text={<>אימון קבוצתי · {long(e.day)}, <bdi className="num">{span(e.start, e.minutes)}</bdi>{!planned && <> · <b>בוטל</b></>}</>}>
    {mode === "view" && <>
      <p>משתתפות: <bdi className="num">{g.people.length}{g.capacity !== null && ` מתוך ${g.capacity}`}</bdi></p>
      {g.people.length > 0 && <ul className="cal-members">{g.people.map((x) => <li key={x.id}>
        <span><Link href={`/coach/clients/${x.rel}?tab=training`}><bdi>{x.name}</bdi></Link><span className="meta">{x.workout}{x.state !== "planned" && ` · ${states[x.state]?.[0] ?? ""}`}</span></span>
        {x.record ? <Link className="btn btn--sm btn--quiet" href={x.record}>מה בוצע<span className="sr-only"> · {x.name}</span></Link>
          : planned && x.state === "planned" && <button type="button" className="btn btn--sm btn--ghost" disabled={pending} onClick={() => inside(() => leaveGroup(id, x.id), `${x.name} הוסרה מהאימון.`)}>הסרה<span className="sr-only"> · {x.name}</span></button>}</li>)}</ul>}
      {said && <div className="banner banner--ok" role="status"><div>{said.text}</div>{said.undo && <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={takeBack}>החזרה</button>}</div>}
      <Refused no={no} pending={pending} anyway={() => add(true)} />
      {planned && g.ahead && (full ? <p className="banner banner--info"><Icon name="info" />הקבוצה מלאה.</p>
        : g.options.length ? <form className="cal-join" aria-label="משתתפת חדשה" onSubmit={(x) => { x.preventDefault(); add(); }}>
          <div className="field"><label htmlFor="gr-who">הוספת משתתפת</label><select id="gr-who" className="select" required disabled={pending} value={option ? who : ""} onChange={(x) => { const o = g.options.find((y) => y.assignmentId === x.target.value); setWho(x.target.value); setKey(o?.workouts[0]?.key ?? ""); setNo(null); setSaid(null); }}>
            <option value="">בחירה</option>{g.options.map((o) => <option key={o.assignmentId} value={o.assignmentId}>{o.name} · {o.programName}</option>)}</select></div>
          {option && <div className="field"><label htmlFor="gr-key">אימון</label><select id="gr-key" className="select" required disabled={pending} value={key} onChange={(x) => { setKey(x.target.value); setNo(null); }}>{option.workouts.map((w) => <option key={w.key} value={w.key}>{w.name}</option>)}</select></div>}
          <button className="btn btn--quiet" disabled={pending}><Icon name="plus" />{pending ? "רגע…" : "הוספה"}</button></form>
        : <p className="muted">{g.people.length ? "אין עוד מתאמנות עם מסלול קבוצתי פעיל ותוכנית משויכת." : "כדי להוסיף משתתפות צריך מתאמנת עם מסלול קבוצתי פעיל ותוכנית משויכת."}</p>)}
      {planned && g.ahead && !full && g.noProgram.length > 0 && <p className="meta">בלי תוכנית פעילה, ולכן לא ברשימה: {g.noProgram.slice(0, 5).map((x, i) => <span key={x.rel}>{i > 0 && ", "}<Link href={`/coach/clients/${x.rel}?tab=training`}><bdi>{x.name}</bdi></Link></span>)}{g.noProgram.length > 5 && ` ועוד ${g.noProgram.length - 5}`}.</p>}
      <Refused no={main.no} pending={main.pending} />
      {planned && !g.started && <div className="cal-acts"><button type="button" className="btn btn--primary" onClick={() => setMode("change")}>הזזה או שינוי</button>
        <button type="button" className="btn btn--quiet" disabled={main.pending} onClick={() => g.people.length ? setMode("cancel") : cancel()}>ביטול האימון</button></div>}
      {!planned && e.stays && <p className="meta">{e.stays}</p>}
    </>}
    {mode === "change" && <form className="stack" aria-label="שינוי האימון" onSubmit={(x) => { x.preventDefault(); change(); }}>
      <WhenFields id="gm" when={at} set={(w) => { setWhen(w); main.clear(); }} disabled={main.pending} />
      <ClosedNote rules={rules} day={at.day} />
      {g.people.length > 0 && <p className="meta">למועד החדש יעברו {everyone}.</p>}
      <Refused no={main.no} pending={main.pending} take={(n) => { const to = { ...at, day: n.date, time: n.time }; setWhen(to); change(to); }} anyway={() => change(at, true)} />
      <div className="cal-acts"><button className="btn btn--primary" disabled={main.pending}>{main.pending ? "שומרת…" : "שמירה"}</button><button type="button" className="btn btn--ghost" disabled={main.pending} onClick={() => { setMode("view"); main.clear(); }}>חזרה</button></div></form>}
    {mode === "cancel" && <div className="stack"><p>יבוטלו {everyone}.</p><Refused no={main.no} pending={main.pending} />
      <div className="cal-acts"><button type="button" className="btn btn--danger" disabled={main.pending} onClick={cancel}>{main.pending ? "מבטלת…" : "כן, לבטל"}</button><button type="button" className="btn btn--ghost" onClick={() => setMode("view")}>להשאיר</button></div></div>}
  </Frame>;
}
