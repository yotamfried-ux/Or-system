"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { Icon } from "@/components/ui/icons";

const columns: [string, string][] = [["name", "שם"], ["plan", "מסלול"], ["status", "סטטוס"], ["starts_on", "תאריך התחלה"], ["ends_on", "תאריך סיום"], ["remaining_sessions", "אימונים שנותרו"], ["restricted", "הגבלת הזמנות"]];
type State = { k: "idle" } | { k: "working"; text: string } | { k: "stepup" } | { k: "done"; rows: number } | { k: "error"; text: string };
const errText: Record<string, string> = { step_up_required: "נדרש אימות נוסף.", owner_required: "הייצוא זמין רק לבעלת העסק.", rate_limited: "נשלחו יותר מדי בקשות ייצוא. נסי שוב מאוחר יותר.", export_in_progress: "ייצוא אחר עדיין בהכנה." };

/** B13 / T26: owner-only customers export. Real server generation, step-up (TOTP) and a one-time download; nothing is simulated. */
export function ExportPanel() {
  const [cols, setCols] = useState(columns.map(([k]) => k));
  const [st, setSt] = useState<State>({ k: "idle" }); const [code, setCode] = useState("");
  async function run() {
    const sb = supabaseBrowser();
    const { data: s } = await sb.auth.getSession(); const token = s.session?.access_token;
    if (!token) { setSt({ k: "error", text: "צריך להתחבר מחדש." }); return; }
    setSt({ k: "working", text: "מכינה את הקובץ בשרת…" });
    const id = crypto.randomUUID();
    const r = await fetch("/api/v1/exports", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ id, kind: "customers", filters: {}, columns: cols }) });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) { const c = body?.error?.code ?? body?.code ?? "unknown"; if (c === "step_up_required") { setSt({ k: "stepup" }); return; } setSt({ k: "error", text: errText[c] ?? "הייצוא לא הושלם. נסי שוב." }); return; }
    if (!body.downloadToken) { setSt({ k: "error", text: "הקובץ לא מוכן. נסי שוב בעוד רגע." }); return; }
    setSt({ k: "working", text: "מורידה…" });
    const d = await fetch(`/api/v1/exports/${id}/download`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ token: body.downloadToken }) });
    if (!d.ok) { setSt({ k: "error", text: "ההורדה נכשלה או שהקישור כבר נוצל." }); return; }
    const blob = await d.blob(); const name = /filename="([^"]+)"/.exec(d.headers.get("content-disposition") ?? "")?.[1] ?? "customers.xlsx";
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setSt({ k: "done", rows: Number(body.rowCount ?? 0) });
  }
  async function verify() {
    const sb = supabaseBrowser();
    const { data } = await sb.auth.mfa.listFactors(); const f = data?.totp?.find((x) => x.status === "verified");
    if (!f) { setSt({ k: "error", text: "לא הוגדרה אפליקציית אימות לחשבון. יש להגדיר אותה בהגדרות." }); return; }
    const v = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: code.trim() });
    if (v.error) { setSt({ k: "error", text: "הקוד לא תקין או פג תוקף. נסי שוב." }); return; }
    setCode(""); await run();
  }
  return (
    <div className="stack">
      <fieldset className="hf-q"><legend>עמודות בקובץ</legend><div className="choices">{columns.map(([k, l]) => <label key={k} className="choice"><input type="checkbox" checked={cols.includes(k)} onChange={() => setCols(cols.includes(k) ? cols.filter((x) => x !== k) : [...cols, k])} /><span>{l}</span></label>)}</div></fieldset>
      <p className="meta">הקובץ נוצר בשרת, נשמר עד להורדה אחת ונמחק. לא נכללים בו פרטי בריאות, תמונות או הודעות.</p>
      {st.k === "stepup" && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
          <div className="field"><label htmlFor="ex-otp">קוד מאפליקציית האימות</label><input id="ex-otp" className="input num ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></div>
          <button className="btn btn--primary" disabled={code.length !== 6}>אימות והמשך</button>
        </form>
      )}
      {st.k === "working" && <p className="status-line status-line--pending" role="status">{st.text}</p>}
      {st.k === "done" && <p className="banner banner--ok" role="status"><Icon name="check" />הקובץ הורד ({st.rows} שורות).</p>}
      {st.k === "error" && <p className="banner banner--urgent" role="alert">{st.text}</p>}
      {st.k !== "stepup" && <button className="btn btn--primary" style={{ justifySelf: "start" }} disabled={st.k === "working" || !cols.length} onClick={() => void run()}><Icon name="download" />ייצוא לאקסל</button>}
    </div>
  );
}
