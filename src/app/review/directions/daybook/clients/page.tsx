"use client";
import { useMemo, useState } from "react";
import { clients } from "@/review/fixtures";
import { Icon, Initials, Shell } from "../shared";

type St = (typeof clients)[number]["status"];
const ST: Record<St, { icon: string; tone: string }> = {
  attention: { icon: "alert", tone: "red" },
  checkin: { icon: "clipboard", tone: "blue" },
  ending: { icon: "clock", tone: "neutral" },
  health: { icon: "shield", tone: "neutral" },
  ok: { icon: "check", tone: "green" },
  invited: { icon: "mail", tone: "neutral" },
};
const FILTERS: { key: string; label: string; test: (s: St) => boolean }[] = [
  { key: "all", label: "הכל", test: () => true },
  { key: "need", label: "דורשות תשומת לב", test: (s) => s === "attention" || s === "checkin" || s === "health" },
  { key: "ending", label: "מסתיימות בקרוב", test: (s) => s === "ending" },
  { key: "ok", label: "פעילות", test: (s) => s === "ok" },
  { key: "invited", label: "הוזמנו", test: (s) => s === "invited" },
];
const isLatin = (s: string) => /^[A-Za-z]/.test(s);

export default function ClientsPage() {
  const [q, setQ] = useState("");
  const [f, setF] = useState("all");
  const test = FILTERS.find((x) => x.key === f)!.test;
  const rows = useMemo(
    () => clients.filter((c) => test(c.status) && (q.trim() === "" || c.name.toLowerCase().includes(q.trim().toLowerCase()))),
    [q, test],
  );
  return (
    <Shell active="clients">
      <header className="db-pagehead">
        <div className="db-pagehead-text">
          <p className="db-eyebrow">ניהול מתאמנות</p>
          <h1 className="db-display">הלקוחות שלי</h1>
        </div>
        <div className="db-actions">
          <button type="button" className="db-btn"><Icon name="download" size={18} /> ייצוא רשימה</button>
          <button type="button" className="db-btn is-primary"><Icon name="plus" size={18} /> הזמנת לקוחה</button>
        </div>
      </header>

      <div className="db-toolbar">
        <div className="db-field db-search">
          <label className="db-label" htmlFor="cq">חיפוש לפי שם</label>
          <Icon name="search" size={20} />
          <input id="cq" className="db-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="הקלידי שם…" autoComplete="off" />
        </div>
        <div role="group" aria-label="סינון לפי מצב" className="db-chips">
          {FILTERS.map((x) => (
            <button key={x.key} type="button" className="db-fchip" aria-pressed={f === x.key} onClick={() => setF(x.key)}>
              {x.label} <b><bdi>{clients.filter((c) => x.test(c.status)).length}</bdi></b>
            </button>
          ))}
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">מוצגות {rows.length} מתאמנות</p>
      <table className="db-table">
        <caption>מוצגות <bdi>{rows.length}</bdi> מתוך <bdi>{clients.length}</bdi></caption>
        <thead>
          <tr><th scope="col">שם</th><th scope="col">מצב</th><th scope="col">מסלול</th><th scope="col">אימון אחרון</th><th scope="col">עמידה בתוכנית</th><th scope="col">תוקף</th><th scope="col"><span className="sr-only">פעולה</span></th></tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const s = ST[c.status];
            return (
              <tr key={c.id}>
                <td className="c-name" data-label="שם"><span className="db-name"><Initials name={c.name} />{isLatin(c.name) ? <bdi>{c.name}</bdi> : c.name}</span></td>
                <td className="c-status" data-label="מצב"><span className={`db-chip is-${s.tone}`}><Icon name={s.icon} size={15} /> {c.statusLabel}</span></td>
                <td data-label="מסלול">{isLatin(c.plan) ? <bdi>{c.plan}</bdi> : c.plan}</td>
                <td data-label="אימון אחרון">{c.lastWorkout}</td>
                <td data-label="עמידה בתוכנית"><bdi>{c.adherence}</bdi></td>
                <td data-label="תוקף"><bdi>{c.ends}</bdi></td>
                <td className="c-act"><button type="button" className="db-btn is-ghost">פתיחת כרטיס<span className="sr-only"> של {c.name}</span></button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 ? <p className="db-empty">לא נמצאו מתאמנות. נסי שם אחר או נקי את הסינון.</p> : null}
    </Shell>
  );
}
