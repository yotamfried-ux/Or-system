"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { useUndo } from "@/components/ui/undo-bar";
import { attempt } from "@/lib/attempt";
import { addDaysIso, formatShortDate } from "@/lib/dates";
import { LIMITS, type Contact } from "@/lib/contact-rules";
import { contactLater } from "./contact-actions";

/** Who to contact, why, one thing to do about it, or a day to come back to it. */
export function ContactList({ people, today }: { people: Contact[]; today: string }) {
  return <ul className="rp-people">{people.map((p) => <ContactRow key={p.id + p.reasons.map((r) => r.rule).join()} p={p} today={today} />)}</ul>;
}

function ContactRow({ p, today }: { p: Contact; today: string }) {
  const router = useRouter(), undo = useUndo(), id = useId();
  const [gone, setGone] = useState(false), [asking, ask] = useState(false), [error, setError] = useState(""), [day, setDay] = useState(addDaysIso(today, 14));
  const [pending, start] = useTransition();
  const rules = p.reasons.map((r) => r.rule), [first, ...rest] = p.reasons;
  const later = (until: string, only = rules) => start(async () => {
    setError("");
    const r = await attempt(() => contactLater(p.id, only, until));
    if (!r.ok) { setError(r.message); return; }
    setGone(true); ask(false);
    undo({ text: `${p.name}: ${only === rules ? `יחזור לרשימה ב־${formatShortDate(until)}` : "ההודעה סומנה כטופלה"}`, undo: async () => {
      const back = await contactLater(p.id, only, null);
      if (back.ok) setGone(false);
      return back;
    } });
    router.refresh();
  });
  return (
    <li hidden={gone}>
      <div className="rp-people__who"><Link href={`/coach/clients/${p.id}`}><b><bdi>{p.name}</bdi></b></Link><span>{first.text}</span>{rest.length > 0 && <span className="meta">{rest.map((r) => r.text).join(" · ")}</span>}</div>
      <div className="rp-people__act"><Link className="btn btn--sm btn--quiet" href={p.href}>{p.action}<span className="sr-only">: {p.name}</span></Link>
        <button type="button" className="btn btn--sm btn--ghost" aria-expanded={asking} aria-controls={id} onClick={() => ask(!asking)}>לדחות<span className="sr-only"> את {p.name}</span></button></div>
      <div id={id} className="rp-people__more" hidden={!asking && !error}>
        {error && <p className="banner banner--urgent" role="alert">{error}</p>}
        {asking && <>
          <div className="row" role="group" aria-label={`לדחות את ${p.name} עד`}>
            {([["למחר", 1], ["ל־3 ימים", 3], ["לשבוע", 7]] as const).map(([label, n]) => <button key={n} type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => later(addDaysIso(today, n))}>{label}</button>)}
            {first.rule === "message" && <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => later(addDaysIso(today, LIMITS.messageDays + 1), ["message"])}>אין צורך בתשובה</button>}
          </div>
          <form className="row" noValidate onSubmit={(e) => { e.preventDefault(); if (!day || day <= today || day > addDaysIso(today, 90)) setError("אפשר לדחות למועד ב־90 הימים הקרובים."); else later(day); }}>
            <label htmlFor={id + "d"}>או עד</label><input id={id + "d"} type="date" className="input" min={addDaysIso(today, 1)} max={addDaysIso(today, 90)} value={day} onChange={(e) => setDay(e.target.value)} />
            <button className="btn btn--sm btn--quiet" disabled={pending}>דחייה</button>
          </form>
        </>}
      </div>
    </li>
  );
}
