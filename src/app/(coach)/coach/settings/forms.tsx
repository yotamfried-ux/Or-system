"use client";
import { attempt } from "@/lib/attempt";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setDisplayName, setLeadStatus } from "./actions";

export function NameForm({ current }: { current: string }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [v, setV] = useState(current); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  return (
    <form className="row" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await attempt(() => setDisplayName(v)); setMsg({ ok: r.ok, t: r.ok ? "נשמר." : r.message }); if (r.ok) router.refresh(); }); }}>
      <div className="field"><label htmlFor="st-name">שם תצוגה</label><input id="st-name" required className="input" value={v} onChange={(e) => setV(e.target.value)} maxLength={120} /></div>
      <button className="btn btn--quiet" style={{ alignSelf: "end" }} disabled={pending}>{pending ? "שומרת…" : "שמירה"}</button>
      {msg && <span role={msg.ok ? "status" : "alert"} className="meta" style={{ alignSelf: "end", color: msg.ok ? "var(--ok)" : "var(--urgent)" }}>{msg.t}</span>}
    </form>
  );
}

export function LeadActions({ id, changed, status }: { id:string; changed:string|null; status:string }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [reason, setReason] = useState(""); const [err, setErr] = useState<string | null>(null);
  const go = (s: "new" | "contacted" | "closed") => start(async () => { setErr(null);
    try {
      const result=await setLeadStatus(id,changed,s,reason);
      if(result.ok) router.refresh();
      else setErr(result.message);
    } catch {setErr("לא התקבל אישור. אפשר לרענן ולבדוק את מצב הפנייה.");} });
  return (
    <div className="row" style={{ gap: 6 }}>
      {status === "new" && <button className="btn btn--sm btn--quiet" disabled={pending} onClick={() => go("contacted")}>סימון שחזרתי</button>}
      {status !== "closed" && <><label className="sr-only" htmlFor={`lr-${id}`}>סיבת סגירה</label><select id={`lr-${id}`} disabled={pending} className="select" style={{ minHeight: 40, maxWidth: 180 }} value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="">סיבת סגירה</option><option value="joined">הצטרפה</option><option value="not_relevant">לא רלוונטי</option><option value="no_response">אין מענה</option><option value="duplicate">פנייה כפולה</option><option value="other">אחר</option></select>
        <button className="btn btn--sm btn--quiet" disabled={pending} data-needs={reason ? undefined : `lr-${id}`} onClick={() => go("closed")}>סגירה</button></>}
      {status === "closed" && <button className="btn btn--sm btn--ghost" disabled={pending} onClick={() => go("new")}>פתיחה מחדש</button>}
      {err && <span role="alert" className="meta" style={{ color: "var(--urgent)" }}>{err}</span>}
    </div>
  );
}
