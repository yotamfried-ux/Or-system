"use client";
import { useId, useRef, useState } from "react";
import { guideTo } from "@/components/required-guide";
import { Choices, See } from "@/components/ui/choices";
import { Icon } from "@/components/ui/icons";
import { commonLeads, leadLimit, leadOf, leadSample, leadText, leadsText, maxLeads, ordered, sameLeads, type LeadUnit } from "@/lib/leads";

const units: Record<LeadUnit, string> = { minute: "דקות", hour: "שעות", day: "ימים" };

/** All the reminders before a workout, chosen together and saved once. With `general`, null stands for "as for everyone". */
export function LeadsEditor({ value, general, save }: { value: string[] | null; general?: string[]; save: (next: string[] | null) => Promise<boolean> }) {
  const [draft, setDraft] = useState<{ leads: string[] | null } | null>(null);
  const [extra, setExtra] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [full, setFull] = useState(false);
  const [pending, setPending] = useState(false);
  const [n, setN] = useState("");
  const [unit, setUnit] = useState<LeadUnit>("minute");
  const number = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  const id = useId();
  const now = draft ? draft.leads : value, leads = now ?? general ?? [];
  const changed = !!draft && !sameLeads(draft.leads, value);
  const put = (next: string[] | null) => { setFull(false); setDraft({ leads: next }); };
  const over = () => { setFull(true); return null; };

  function toggle(lead: string) {
    if (leads.includes(lead)) return put(leads.filter((x) => x !== lead));
    if (leads.length >= maxLeads) return over();
    put([...leads, lead]);
  }
  /** The time in the open field joins the list. Null: something is missing, and the field says what. */
  function add(): string[] | null {
    const lead = leadOf(n.trim() ? Number(n) : NaN, unit), [least, most] = leadLimit[unit];
    if (!lead) { guideTo(number.current!, `מספר בין ${least} ל־${most}`); return null; }
    if (leads.includes(lead)) { guideTo(number.current!, "התזכורת הזו כבר ברשימה"); return null; }
    if (leads.length >= maxLeads) return over();
    const next = [...leads, lead];
    setExtra((all) => [...all, lead]); put(next); setAdding(false); setN("");
    return next;
  }
  async function store() {
    let next = now;
    // A time that was typed and not added yet was meant too.
    if (now && adding && n.trim()) { next = add(); if (!next) return; }
    setPending(true);
    const ok = await save(next && ordered(next));
    setPending(false);
    if (!ok) return;
    setDraft(null); setAdding(false); setN("");
    box.current?.focus();
  }

  const options = ordered([...new Set([...commonLeads, ...leads, ...extra])]);
  return <div className="lead-box" ref={box} tabIndex={-1} aria-label="תזכורות לפני אימון" role="group">
    {general && <Choices legend="אילו תזכורות" value={now ? "own" : "general"} options={[["general", `כמו לכולם (${leadsText(general)})`], ["own", "תזכורות אישיות"]]}
      change={(c) => { setAdding(false); put(c === "general" ? null : value ?? general); }} />}
    {now && <>
      <fieldset className="pick"><legend>מתי לשלוח תזכורת במייל <span className="meta">אפשר כמה</span></legend><div className="choices">
        {options.map((lead) => <label key={lead} className="choice"><input type="checkbox" checked={leads.includes(lead)} disabled={pending} onChange={() => toggle(lead)} /><span>{leadText(lead)}</span></label>)}
        <button type="button" className="btn btn--sm btn--quiet" aria-expanded={adding} aria-controls={id} disabled={pending} onClick={() => setAdding(!adding)}><Icon name="plus" size={16} />זמן אחר</button>
      </div></fieldset>
      <form id={id} hidden={!adding} className="lead-add" noValidate onSubmit={(e) => { e.preventDefault(); add(); }}>
        {adding && <>
          <div className="field"><label className="set-label" htmlFor={id + "n"}>כמה זמן לפני</label><input id={id + "n"} ref={number} autoFocus className="input" type="number" inputMode="numeric" min={leadLimit[unit][0]} max={leadLimit[unit][1]} value={n} onChange={(e) => setN(e.target.value)} /></div>
          <div className="field"><label className="set-label" htmlFor={id + "u"}>יחידה</label><select id={id + "u"} className="select" value={unit} onChange={(e) => setUnit(e.target.value as LeadUnit)}>{Object.entries(units).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
          <button className="btn btn--quiet">הוספה</button>
        </>}
      </form>
      {full && <p className="banner banner--info" role="alert"><Icon name="info" /><span>אפשר עד {maxLeads} תזכורות. מורידים אחת, ואז מוסיפים.</span></p>}
    </>}
    <See title={leads.length ? "לדוגמה, לאימון בשעה 18:00" : general ? "מה יקרה" : undefined}>
      {leads.length ? <ul className="lead-see">{ordered(leads).map((lead) => { const s = leadSample(lead); return <li key={lead}><b>{leadText(lead)}</b><span>מגיע מייל ב־<bdi className="num">{s.at}</bdi>: ״יש לך אימון {s.day ?? "ביום חמישי, 31.12"} בשעה <bdi className="num">18:00</bdi>״</span></li>; })}</ul>
        : <p>לא מגיעה תזכורת לאימון. המועדים מופיעים אצל המתאמנים במסך התוכנית.</p>}
    </See>
    {(changed || pending || adding) && <div className="lead-save"><button type="button" className="btn btn--primary" disabled={pending} onClick={store}>{pending ? "שומרת…" : "שמירה"}</button>
      <button type="button" className="btn btn--ghost" disabled={pending} onClick={() => { setDraft(null); setAdding(false); setFull(false); setN(""); box.current?.focus(); }}>בלי לשנות</button>
      {changed && !pending && <span className="meta" role="status">עוד לא נשמר</span>}</div>}
  </div>;
}
