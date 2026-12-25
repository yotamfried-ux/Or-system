"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { Icon } from "@/components/ui/icons";
import { letter, MAX_WORKOUTS } from "@/lib/programs/model";
import { parts, splits, type Split } from "@/lib/programs/training";
import type { Source } from "@/server/programs";
import { findSources, startDraft, type Begin } from "../../actions";

const count = (n: number) => n === 1 ? "אימון אחד" : `${n} אימונים`;
type From = Begin["from"];

export function Start({ relationshipId, current, list, chosen }: { relationshipId: string; current: boolean; list: { items: Source[]; more: boolean }; chosen: Source | null }) {
  const router = useRouter();
  const [from, setFrom] = useState<From>(chosen ? "copy" : current ? "current" : "new");
  const [split, setSplit] = useState<Split>("full"), [n, setN] = useState<number>(splits[0].count);
  const [source, setSource] = useState<Source | null>(chosen);
  const [problem, setProblem] = useState(""), [pending, start] = useTransition();

  const begin = () => start(async () => {
    setProblem("");
    const r = await attempt(() => startDraft(relationshipId, from === "new" ? { from, split, count: n } : from === "copy" ? { from, program: source!.id, version: source!.version } : { from }));
    // Another device may have opened a draft meanwhile. The page shows it.
    if (r.ok || r.code === "program_draft_changed") router.refresh(); else setProblem(r.message);
  });
  const option = (value: From, title: string, note: string, inside?: React.ReactNode) => <div className={`pp-opt ${from === value ? "is-on" : ""}`}>
    <label><input type="radio" name="from" value={value} checked={from === value} onChange={() => setFrom(value)} /><span><b>{title}</b><span className="meta">{note}</span></span></label>
    {from === value && inside && <div className="pp-opt__in">{inside}</div>}</div>;

  return <form className="stack pp-narrow" onSubmit={(e) => { e.preventDefault(); begin(); }}>
    <fieldset className="field" disabled={pending}><legend>ממה מתחילים?</legend><div className="pp-opts">
      {current && option("current", "מהתוכנית הנוכחית", "הכול כבר בפנים, משנים רק מה שצריך")}
      {option("new", "מתוכנית חדשה", "בוחרים סוג ומספר אימונים", <>
        <fieldset className="field"><legend>סוג האימון</legend><div className="choices">{splits.map((s) => <label className="choice" key={s.key}>
          <input type="radio" name="split" value={s.key} checked={split === s.key} onChange={() => { setSplit(s.key); setN(s.count); }} /><span>{s.label}</span></label>)}</div></fieldset>
        <div className="field" role="group" aria-labelledby="pp-n"><span className="label" id="pp-n">כמה אימונים שונים?</span><div className="pp-step">
          <button type="button" className="iconbtn" aria-label="אימון אחד פחות" disabled={n <= 1} onClick={() => setN(n - 1)}><Icon name="minus" /></button>
          <b aria-live="polite">{count(n)}</b>
          <button type="button" className="iconbtn" aria-label="עוד אימון" disabled={n >= MAX_WORKOUTS} onClick={() => setN(n + 1)}><Icon name="plus" /></button></div></div>
        <ul className="pp-prev" aria-label="האימונים שייווצרו">{parts(split, n).map(([name], i) => <li key={i}><bdi>{letter(i)}</bdi>{name || "אימון"}</li>)}</ul></>)}
      {option("copy", "מהעתקה של תוכנית אחרת", "המקור לא משתנה", <Sources relationshipId={relationshipId} first={list} chosen={source} choose={setSource} />)}
    </div></fieldset>
    {problem && <p className="banner banner--urgent" role="alert"><Icon name="alert" />{problem}</p>}
    <button className="btn btn--primary pp-go" disabled={pending}>{pending ? "פותחים…" : "המשך לתרגילים"}</button>
  </form>;
}

function Sources({ relationshipId, first, chosen, choose }: { relationshipId: string; first: { items: Source[]; more: boolean }; chosen: Source | null; choose: (s: Source) => void }) {
  const [q, setQ] = useState(""), [page, setPage] = useState(1);
  const [found, setFound] = useState(first), [problem, setProblem] = useState(false), [busy, setBusy] = useState(false), [turn, setTurn] = useState(0);
  const untouched = useRef(true);
  useEffect(() => {
    if (untouched.current) return;
    let live = true;
    const timer = setTimeout(() => findSources(relationshipId, q, page).then((r) => { if (live) { setFound((f) => page > 1 ? { items: [...f.items, ...r.items], more: r.more } : r); setProblem(false); } },
      () => { if (live) setProblem(true); }).finally(() => { if (live) setBusy(false); }), 200);
    return () => { live = false; clearTimeout(timer); };
  }, [relationshipId, q, page, turn]);
  const ask = (q: string, page: number) => { untouched.current = false; setBusy(true); setQ(q); setPage(page); setTurn((n) => n + 1); };
  const rows = chosen && !q && !found.items.some((s) => s.id === chosen.id) ? [chosen, ...found.items] : found.items;
  return <>
    <div className="pp-search"><Icon name="search" size={20} /><input className="input" type="search" value={q} maxLength={160} placeholder="חיפוש תוכנית" aria-label="חיפוש תוכנית לפי שם התוכנית או המתאמן/ת" onChange={(e) => ask(e.target.value, 1)}
      onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} /></div>
    <fieldset className="pp-pick" data-require-one="" aria-busy={busy}><legend className="sr-only">איזו תוכנית להעתיק?</legend>
      <ul>{rows.map((s) => <li key={s.id}><label><input type="radio" name="source" value={s.id} checked={chosen?.id === s.id} onChange={() => choose(s)} />
        <span><b><bdi>{s.name}</bdi></b><span className="meta">{s.note} · {count(s.count)}</span></span></label></li>)}</ul>
      {!rows.length && !busy && !problem && <p className="muted">{q ? "לא מצאנו תוכנית כזאת." : "עוד אין תוכניות להעתיק מהן."}</p>}
      {found.more && <button type="button" className="btn btn--sm btn--quiet" disabled={busy} onClick={() => ask(q, page + 1)}>עוד תוכניות</button>}</fieldset>
    <p className="sr-only" role="status">{busy ? "מחפשים…" : `${rows.length} תוכניות ברשימה`}</p>
    {problem && <p className="banner banner--urgent" role="alert"><Icon name="alert" /><span>החיפוש לא הצליח. <button type="button" className="btn btn--sm btn--quiet" onClick={() => ask(q, page)}>ניסיון נוסף</button></span></p>}
  </>;
}
