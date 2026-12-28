"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { Icon } from "@/components/ui/icons";
import { guideTo } from "@/components/required-guide";
import { Show } from "./show";
import type { Choice } from "@/server/programs";
import { findExercises } from "../../actions";
import { saveExercise } from "../../exercises/actions";

export function Thumb({ of, size = 44 }: { of?: Pick<Choice, "image" | "video">; size?: number }) {
  return <span className="pp-th" style={{ width: size, height: size }} aria-hidden="true">{of?.image ? <img src={of.image} alt="" width={size} height={size} loading="lazy" decoding="async" /> : <Icon name={of?.video ? "video" : "dumbbell"} size={20} />}</span>;
}

/** Exercises to put in a workout: several at once, in the order they were marked, or one instead of another. */
export function Picker({ areas, area: first, present, swap, rest, add }: {
  areas: string[]; area: string; present: Set<string>; swap?: string;
  /** Two usual rests, when the coach set a different one for accessory exercises. */
  rest: { main: number; accessory: number } | null;
  add: (chosen: Choice[], together: boolean, accessory: boolean) => void;
}) {
  const [ask, setAsk] = useState({ q: "", area: areas.includes(first) ? first : "", page: 1, turn: 0 });
  const [got, setGot] = useState<{ turn: number; items: Choice[]; more: boolean; failed?: boolean } | null>(null);
  const [chosen, setChosen] = useState<Choice[]>([]), [accessory, setAccessory] = useState(false), [writing, setWriting] = useState(false), [shown, setShown] = useState<Choice | null>(null);
  const from = useRef<HTMLElement | null>(null), back = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (shown) back.current?.focus({ preventScroll: true }); else from.current?.focus({ preventScroll: true }); }, [shown]);
  const list = useRef<HTMLUListElement>(null), chips = useRef<HTMLDivElement>(null);
  const { q, area, page, turn } = ask, waiting = got?.turn !== turn;

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => findExercises(q.trim(), area, page).then((r) => {
      if (!live) return;
      setGot((g) => ({ turn, items: page > 1 && g ? [...g.items, ...r.items] : r.items, more: r.more }));
    }, () => { if (live) setGot((g) => ({ turn, items: page > 1 && g ? g.items : [], more: false, failed: true })); }), q ? 200 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [q, area, page, turn]);
  useEffect(() => { chips.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, []);
  const go = (next: Partial<typeof ask>) => { setWriting(false); setAsk((a) => ({ ...a, page: 1, ...next, turn: a.turn + 1 })); if (!next.page) list.current?.scrollTo(0, 0); };
  const mark = (x: Choice) => setChosen((all) => all.some((y) => y.id === x.id) ? all.filter((y) => y.id !== x.id) : [...all, x]);
  const items = (got?.items ?? []).filter((x) => x.id !== swap), n = chosen.length;

  const face = (x: Choice) => <button type="button" className="pp-one" onClick={(e) => { from.current = e.currentTarget; setShown(x); }}><Thumb of={x} size={52} /><span><b><span className="sr-only">פתיחת התרגיל </span><bdi>{x.name}</bdi></b><span className="meta">{[q ? x.area : "", x.gear, present.has(x.id) ? "כבר באימון" : ""].filter(Boolean).join(" · ") || x.area}</span></span></button>;
  const on = !!shown && chosen.some((y) => y.id === shown.id);
  return <>
    {shown && <><div className="pp-look"><div className="pp-look__h"><button type="button" className="pp-icb" ref={back} aria-label="חזרה לרשימת התרגילים" onClick={() => setShown(null)}><Icon name="back" /></button><h3><bdi>{shown.name}</bdi></h3></div><Show key={shown.id} id={shown.id} name={shown.name} /></div>
      <div className="pp-foot"><button type="button" className="btn btn--primary" onClick={() => { if (swap) return add([shown], false, false); if (!on) mark(shown); setShown(null); }}>{swap ? "להחליף בתרגיל הזה" : on ? "כבר סומן, חזרה לרשימה" : "סימון וחזרה לרשימה"}</button></div></>}
    <div className="pp-search" hidden={!!shown}><Icon name="search" size={20} /><input id="pp-q" className="input" type="search" value={q} maxLength={160} placeholder="חיפוש תרגיל" aria-label="חיפוש תרגיל" onChange={(e) => go({ q: e.target.value })} /></div>
    <div className="pp-chips" role="group" aria-label="אזור בגוף" ref={chips} hidden={!!shown}>{[["", "בשימוש לאחרונה"], ...areas.map((a) => [a, a])].map(([value, label]) =>
      <button type="button" key={value} className="pp-chip" aria-pressed={!q && area === value} onClick={() => go({ q: "", area: value })}>{label}</button>)}</div>
    <ul className="pp-list" ref={list} aria-busy={waiting} hidden={!!shown}>
      {items.map((x) => <li key={x.id} className="pp-row">{face(x)}{swap ? <button type="button" className="pp-icb" aria-label={`להחליף ב${x.name}`} onClick={() => add([x], false, false)}><Icon name="swap" /></button>
        : <input type="checkbox" className="pp-ck" aria-label={x.name} checked={chosen.some((y) => y.id === x.id)} data-n={chosen.findIndex((y) => y.id === x.id) + 1 || ""} onChange={() => mark(x)} />}</li>)}
      {!waiting && got?.failed && <li className="pp-list__say" role="alert"><p>לא הצלחנו לטעון את התרגילים.</p><button type="button" className="btn btn--quiet" onClick={() => go({ page })}>ניסיון נוסף</button></li>}
      {!waiting && !got?.failed && !items.length && <li className="pp-list__say"><p className="muted">{q ? <>לא מצאנו ״<bdi>{q.trim()}</bdi>״ במאגר.</> : area ? "אין תרגילים באזור הזה." : "עוד לא נבנו תוכניות. בוחרים אזור בגוף או מחפשים."}</p></li>}
      {got?.more && <li className="pp-list__say"><button type="button" className="btn btn--quiet" disabled={waiting} onClick={() => go({ page: page + 1 })}>עוד תרגילים</button></li>}
      {!waiting && !!q.trim() && <li className="pp-list__say">{writing ? <NewExercise name={q.trim()} areas={areas} area={area} done={(x) => { setWriting(false); if (swap) return add([x], false, false); setChosen((all) => [...all, x]); setGot((g) => g && { ...g, items: [x, ...g.items] }); }} />
        : <button type="button" className={items.length ? "pp-link" : "btn btn--quiet"} onClick={() => setWriting(true)}>{!items.length && <Icon name="plus" />}להוסיף את ״<bdi>{q.trim()}</bdi>״ כתרגיל חדש</button>}</li>}
    </ul>
    <p className="sr-only" role="status">{waiting ? "" : `${items.length} תרגילים ברשימה`}</p>
    {!swap && !shown && <div className="pp-foot">
      {rest && <label className="pp-foot__acc"><input type="checkbox" checked={accessory} onChange={(e) => setAccessory(e.target.checked)} /><span>תרגילי עזר, <bdi className="num">{accessory ? rest.accessory : rest.main}</bdi> שניות מנוחה</span></label>}
      {(n === 2 || n === 3) && <button type="button" className="btn btn--quiet" onClick={() => add(chosen, true, accessory)}>{n === 2 ? "כסופר סט" : "כשלושה ברצף"}</button>}
      <button type="button" className="btn btn--primary" onClick={() => n ? add(chosen, false, accessory) : guideTo(document.getElementById("pp-q"), "קודם מסמנים תרגיל מהרשימה")}>{n === 0 ? "בוחרים תרגילים מהרשימה" : n === 1 ? "הוספת תרגיל אחד" : `הוספת ${n} תרגילים`}</button></div>}
  </>;
}

/** An exercise that is not in the library yet. The instructions and the video are added in the library, when there is time. */
function NewExercise({ name, areas, area, done }: { name: string; areas: string[]; area: string; done: (x: Choice) => void }) {
  const [where, setWhere] = useState(area), [problem, setProblem] = useState(""), [pending, start] = useTransition(), [id] = useState(() => crypto.randomUUID());
  return <form className="stack-sm pp-new" onSubmit={(e) => {
    e.preventDefault();
    start(async () => {
      const r = await attempt(() => saveExercise({ id, revision: null, name, nameEn: "", muscles: "", category: where.trim(), equipment: "", instructions: "", keyPoints: "", commonMistakes: "", notes: "", video: null, alternativesNA: false }));
      if (r.ok) done({ id, name, area: where.trim(), gear: "", image: null, video: false, archived: false }); else setProblem(r.message);
    });
  }}>
    <div className="field"><label htmlFor="pp-new-area">באיזה אזור בגוף ״<bdi>{name}</bdi>״?</label>
      {areas.length ? <select id="pp-new-area" className="select" required value={where} onChange={(e) => setWhere(e.target.value)}><option value="">בחירת אזור</option>{areas.map((a) => <option key={a}>{a}</option>)}</select>
        : <input id="pp-new-area" className="input" required maxLength={80} value={where} onChange={(e) => setWhere(e.target.value)} />}</div>
    <p className="meta">את ההנחיות והסרטון מוסיפים אחר כך במאגר התרגילים.</p>
    {problem && <p className="banner banner--urgent" role="alert">{problem}</p>}
    <button className="btn btn--primary" disabled={pending}>{pending ? "שומרים…" : "שמירה ובחירה"}</button>
  </form>;
}
