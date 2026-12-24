"use client";
import { attempt } from "@/lib/attempt";
import { useState, useTransition } from "react";
import { sendMessage } from "@/components/chat/actions";

export type UpgradeOption = { code: string; title: string; detail: string };

/** Plan change request: sends a chat message to Or, who changes the membership (coach-side RPC). No payment is taken here. */
export function UpgradeOptions({ relationshipId, options }: { relationshipId: string; options: UpgradeOption[] }) {
  const [busy, start] = useTransition(); const [sent, setSent] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  return (
    <div className="stack" style={{ gap: 12 }}>
      <ul className="acc-plans">{options.map((o) => (
        <li key={o.code} className={`acc-plan${sent === o.code ? " is-sent" : ""}`}>
          <span><b>{o.title}</b><span className="meta">{o.detail}</span></span>
          <button type="button" className="btn btn--sm btn--quiet" disabled={busy || sent !== null} aria-label={`בקשת מעבר ל${o.title}`}
            onClick={() => start(async () => { setErr(null); const r = await attempt(() => sendMessage(relationshipId, crypto.randomUUID(), `היי אור, אשמח לעבור למסלול "${o.title}". אפשר לדבר על זה?`)); if (r.ok) setSent(o.code); else setErr(r.message); })}>
            {sent === o.code ? "נשלח" : "בקשת מעבר"}</button>
        </li>))}</ul>
      {sent && <p className="banner banner--ok" role="status">הבקשה נשלחה לאור בצ׳אט. אור תחזור אליך עם הפרטים, והשינוי ייכנס לתוקף רק אחרי אישור.</p>}
      {err && <p className="banner banner--urgent" role="alert">{err}</p>}
    </div>
  );
}
