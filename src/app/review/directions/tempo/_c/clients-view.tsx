"use client";
import { useMemo, useState } from "react";
import { Icon } from "./icons";

type C = { id: string; name: string; plan: string; status: string; statusLabel: string; lastWorkout: string; adherence: string; ends: string };
const smeta: Record<string, { icon: string }> = {
  attention: { icon: "alert" }, checkin: { icon: "note" }, ending: { icon: "clock" }, health: { icon: "heart" }, ok: { icon: "check" }, invited: { icon: "mail" },
};
const ltr = (s: string) => (/[A-Za-z0-9]/.test(s) ? <bdi>{s}</bdi> : s);

export function ClientsView({ clients }: { clients: C[] }) {
  const [q, setQ] = useState("");
  const [f, setF] = useState("all");
  const chips = useMemo(() => {
    const m = new Map<string, { label: string; n: number }>();
    clients.forEach((c) => { const e = m.get(c.status) ?? { label: c.statusLabel, n: 0 }; e.n++; m.set(c.status, e); });
    return [{ key: "all", label: "הכל", n: clients.length }, ...[...m].map(([key, v]) => ({ key, ...v }))];
  }, [clients]);
  const rows = clients.filter((c) => (f === "all" || c.status === f) && c.name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <>
      <div className="t-tools">
        <div className="t-field t-field--search">
          <label htmlFor="cq">חיפוש לפי שם</label>
          <div className="t-input-ico"><Icon name="search" /><input id="cq" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="למשל: נועה" autoComplete="off" /></div>
        </div>
        <div role="group" aria-label="סינון לפי סטטוס" className="t-chips">
          {chips.map((c) => (
            <button key={c.key} type="button" className="t-chip" aria-pressed={f === c.key} onClick={() => setF(c.key)}>
              {c.label} <span className="t-chip__n"><bdi>{c.n}</bdi></span>
            </button>
          ))}
        </div>
      </div>
      <p className="t-count t-count--line" role="status" aria-live="polite">מוצגות <bdi>{rows.length}</bdi> מתוך <bdi>{clients.length}</bdi></p>

      {rows.length === 0 ? (
        <p className="t-empty">לא נמצאה לקוחה שמתאימה. אפשר לנקות את החיפוש או לבחור סטטוס אחר.</p>
      ) : (
        <table className="t-table">
          <caption className="sr-only">רשימת הלקוחות</caption>
          <thead><tr><th scope="col">שם</th><th scope="col">מסלול</th><th scope="col">סטטוס</th><th scope="col">אימון אחרון</th><th scope="col">עמידה בשבוע</th><th scope="col">סיום מסגרת</th><th scope="col"><span className="sr-only">פעולה</span></th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className={`t-row t-row--${c.status}`}>
                <th scope="row" className="t-row__name">{ltr(c.name)}</th>
                <td data-label="מסלול">{ltr(c.plan)}</td>
                <td data-label="סטטוס"><span className={`t-status t-status--${c.status}`}><Icon name={smeta[c.status].icon} size={16} /> {c.statusLabel}</span></td>
                <td data-label="אימון אחרון">{c.lastWorkout}</td>
                <td data-label="עמידה בשבוע" className="t-num"><bdi>{c.adherence}</bdi></td>
                <td data-label="סיום מסגרת"><bdi>{c.ends}</bdi></td>
                <td className="t-row__act"><button type="button" className="t-btn t-btn--ghost">פתיחת כרטיס<span className="sr-only"> של {c.name}</span></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
