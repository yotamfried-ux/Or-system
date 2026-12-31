"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { guideTo } from "@/components/required-guide";
import { Icon } from "@/components/ui/icons";
import { attempt } from "@/lib/attempt";
import { formatDate } from "@/lib/dates";
import type { ProteinLog } from "@/server/trainee";
import { saveProtein } from "./actions";

const amount = (n: number) => new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 }).format(n);

/** Grams of protein per day. The average of these days is what the check-in uses. */
export function Protein({ relationshipId, log }: { relationshipId: string; log: ProteinLog }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [day, setDay] = useState(log.days[0].day);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const saved = (d: string) => log.days.find((x) => x.day === d)?.grams ?? null;
  const name = (d: string) => d === log.days[0].day ? "היום" : d === log.days[1].day ? "אתמול" : formatDate(d + "T12:00:00Z", { weekday: "long", day: "numeric", month: "numeric" });
  const now = saved(day), value = typed[day] ?? (now === null ? "" : String(now));
  const send = (grams: number | null) => start(async () => {
    setMsg(null);
    const r = await attempt(() => saveProtein(relationshipId, day, grams));
    if (!r.ok) return setMsg({ ok: false, text: r.message });
    setTyped((t) => Object.fromEntries(Object.entries(t).filter(([k]) => k !== day)));
    setMsg({ ok: true, text: grams === null ? `הרישום של ${name(day)} נמחק.` : `נשמר: ${amount(grams)} גרם, ${name(day)}.` });
    router.refresh();
  });
  return (
    <div className="stack-sm">
      <form className="th-protein" noValidate onSubmit={(e) => {
        e.preventDefault();
        const text = value.trim().replace(",", "."), grams = Number(text);
        if (!/^\d+(\.\d+)?$/.test(text) || grams >= 1000) return guideTo(document.getElementById("pr-g"), text ? "כמות בגרמים, למשל 95" : "שדה חובה");
        send(grams);
      }}>
        <div className="field"><label htmlFor="pr-d">יום</label><select id="pr-d" className="select" value={day} disabled={busy} onChange={(e) => { setDay(e.target.value); setMsg(null); }}>
          {log.days.map((d) => <option key={d.day} value={d.day}>{name(d.day)}</option>)}</select></div>
        <div className="field"><label htmlFor="pr-g">חלבון (גרם)</label><input id="pr-g" className="input num" inputMode="decimal" autoComplete="off" readOnly={busy} value={value} onChange={(e) => { setTyped({ ...typed, [day]: e.target.value }); setMsg(null); }} /></div>
        <button className="btn btn--primary" disabled={busy}>{busy ? "שומרים…" : now === null ? "שמירה" : "עדכון"}</button>
      </form>
      {msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"}`} role={msg.ok ? "status" : "alert"}><Icon name={msg.ok ? "check" : "alert"} />{msg.text}</p>}
      {now !== null && <button type="button" className="btn btn--sm btn--ghost" style={{ justifySelf: "start" }} disabled={busy} onClick={() => send(null)}>מחיקת הרישום של {name(day)}</button>}
      <details className="th-protein__days"><summary>שבעת הימים האחרונים</summary>
        <ul className="list">{log.days.map((d) => <li key={d.day} className="spread"><span>{name(d.day)}</span><b>{d.grams === null ? <span className="meta">לא נרשם</span> : <><bdi className="num">{amount(d.grams)}</bdi> גרם</>}</b></li>)}</ul>
      </details>
    </div>
  );
}
