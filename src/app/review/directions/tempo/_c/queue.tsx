"use client";
import { useState } from "react";
import { Icon } from "./icons";

type Item = { id: string; kind: "pain" | "checkin" | "membership" | "health"; who: string; what: string; when: string; action: string };

const meta = {
  pain: { label: "דיווח כאב", icon: "alert", done: "הדיווח נפתח לצפייה" },
  checkin: { label: "שאלון מעקב", icon: "note", done: "השאלון נפתח" },
  membership: { label: "חידוש מסגרת", icon: "clock", done: "הצעת חידוש נשלחה" },
  health: { label: "הצהרת בריאות", icon: "heart", done: "בקשת חידוש נשלחה" },
} as const;

export function AttentionQueue({ items }: { items: Item[] }) {
  const [done, setDone] = useState<Record<string, boolean>>({});
  return (
    <ol className="t-queue">
      {items.map((it, i) => {
        const m = meta[it.kind];
        const isDone = !!done[it.id];
        return (
          <li key={it.id} className={`t-lane t-lane--${it.kind}${isDone ? " is-done" : ""}`}>
            <span className="t-lane__no" aria-hidden="true">{i + 1}</span>
            <div className="t-lane__body">
              <p className="t-lane__kind"><Icon name={isDone ? "check" : m.icon} size={18} /> <span>{m.label}</span>{it.kind === "pain" && !isDone && <span className="t-lane__urgent"> · דחוף, לטיפול ראשון</span>}</p>
              <h3 className="t-lane__who">{it.who}</h3>
              <p className="t-lane__what">{it.what}{it.when && <> · <span className="t-muted">{it.when}</span></>}</p>
            </div>
            <div className="t-lane__act">
              {isDone ? (
                <p className="t-lane__ok" role="status"><Icon name="check" size={18} /> {m.done}
                  <button type="button" className="t-link" onClick={() => setDone((d) => ({ ...d, [it.id]: false }))}>ביטול</button></p>
              ) : (
                <button type="button" className={it.kind === "pain" ? "t-btn t-btn--danger" : "t-btn t-btn--ink"} onClick={() => setDone((d) => ({ ...d, [it.id]: true }))}>
                  {it.action} <Icon name="arrow" size={18} />
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
