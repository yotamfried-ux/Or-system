"use client";
import { useRef, useState } from "react";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";

const CUSTOMER_COLUMNS: [string, string][] = [
  ["name", "שם"],
  ["plan", "מסלול"],
  ["status", "סטטוס"],
  ["starts_on", "תאריך התחלה"],
  ["ends_on", "תאריך סיום"],
  ["remaining_sessions", "אימונים שנותרו"],
  ["restricted", "הגבלת הזמנות"],
];

const FINANCIAL_SHEETS: [string, string][] = [
  ["summary", "סיכום"],
  ["payments", "תשלומים"],
  ["refunds", "החזרים"],
  ["outstanding", "יתרות פתוחות"],
];

type State =
  | { k: "idle" }
  | { k: "confirm"; kind: "customers" | "financial"; label: string }
  | { k: "working"; text: string }
  | { k: "done"; rows: number; kind: "customers" | "financial" }
  | { k: "error"; text: string };

const errText: Record<string, string> = {
  owner_required: "הייצוא זמין רק לבעלת העסק.",
  rate_limited: "נשלחו יותר מדי בקשות ייצוא. נסי שוב מאוחר יותר.",
  export_in_progress: "ייצוא אחר עדיין בהכנה.",
  invalid_export_scope: "טווח הייצוא או הסינון אינו תקין.",
  export_too_large:"הקובץ גדול מדי. צמצמי את הסינון.",
  invalid_part:"חלק זה אינו קיים. בדקי את מספר החלקים בתצוגת חלק 1.",
  stale_preview:"הנתונים השתנו. יש לבדוק מחדש את היקף הייצוא ולאשרו.",
  export_failed: "הכנת הקובץ נכשלה בשרת. נסי שוב.",
  export_unavailable: "הקובץ אינו זמין להורדה. נסי להפיק מחדש.",
  step_up_required: "נדרש אימות דו-שלבי (MFA) מחדש לביצוע ייצוא.",
  login_required: "פג תוקף ההתחברות. התחברי מחדש ונסי שוב.",
  forbidden: "אין הרשאה לביצוע ייצוא.",
};

/** B13 / B14: owner-only Customers & Financial XLSX export with explicit scope, filters, confirmation, and retry. */
export function ExportPanel({
  from,
  to,
  tier,
  customerFilters = {},
}: {
  from: string;
  to: string;
  tier: string;
  customerFilters?: { quick?:string;sort?:string;query?: string; status?: string; tier?: string; expiring_within_days?: number };

}) {
  const [kind, setKind] = useState<"customers" | "financial">("customers");
  const [cols, setCols] = useState(CUSTOMER_COLUMNS.map(([k]) => k));
  const [finSheets, setFinSheets] = useState(FINANCIAL_SHEETS.map(([k]) => k));
  const [custStatus, setCustStatus] = useState(customerFilters.status ?? "");
  const [custTier, setCustTier] = useState(customerFilters.tier ?? tier ?? "");
  const [custQuery, setCustQuery] = useState(customerFilters.query ?? "");
  const [custExpiring, setCustExpiring] = useState(customerFilters.expiring_within_days ? String(customerFilters.expiring_within_days) : "");
  const [st, setSt] = useState<State>({ k: "idle" });

  const [part,setPart]=useState("1");
  const [quick,setQuick]=useState(customerFilters.quick??"all");
  const [sort,setSort]=useState(customerFilters.sort??"name");
  function buildPayload() {
    if (kind === "financial") {
      const filters: Record<string, string | number> = { from, to,part:Number(part) };
      if (tier) filters.tier = tier;
      return { kind: "financial" as const, filters, columns: finSheets };
    }
    const filters: Record<string, string | number> = {part:Number(part),quick,sort};
    if (custQuery.trim()) filters.query = custQuery.trim();
    if (custStatus) filters.status = custStatus;
    if (custTier) filters.tier = custTier;
    if (custExpiring && Number(custExpiring) > 0) filters.expiring_within_days = Number(custExpiring);
    return { kind: "customers" as const, filters, columns: cols };
  }

  const confirmed=useRef<(ReturnType<typeof buildPayload>&{id:string;preview:string})|null>(null);
  async function requestConfirm() {
    confirmed.current=null;
    const payload={id:crypto.randomUUID(),...buildPayload()};
    setSt({k:"working",text:"בודקת את הנתונים…"});
    try {
      const r=await fetch("/api/v1/exports",{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({...payload,preview:true})});
      const body=await r.json();
      if(!r.ok||!Number.isInteger(body.rowCount)||!Number.isInteger(body.parts)||!body.preview){
        setSt({k:"error",text:errText[body.error?.code]??"לא ניתן לאמת את היקף הייצוא. נסי שוב."});
        return;
      }
      confirmed.current={...payload,preview:body.preview};
      const names=(kind==="customers"?CUSTOMER_COLUMNS:FINANCIAL_SHEETS)
        .filter(([k])=>payload.columns.includes(k)).map(([,v])=>v).join(", ");
      setSt({k:"confirm",kind,label:
        `חלק ${part} מתוך ${body.parts} · ${body.rowCount} שורות בקובץ · ${body.total} רשומות פירוט בכל החלקים · ${names}`});
    } catch { setSt({k:"error",text:"בדיקת היקף הייצוא נכשלה. נסי שוב."}); }
  }

  async function runExport() {
    const payload=confirmed.current;
    if(!payload) return;
    const {id}=payload;
    setSt({k:"working",text:"מכינה את קובץ ה-Excel בשרת…"});
    try {
      const r = await fetch("/api/v1/exports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        const c = body?.error?.code ?? body?.code ?? "unknown";
        if(c!=="export_in_progress" && r.status<500) confirmed.current=null;
        setSt({ k: "error", text: errText[c] ?? "הייצוא לא הושלם. נסי שוב." });
        return;
      }
      if (!body.downloadToken) {
        confirmed.current=null;
        setSt({k:"error",text:body.state==="downloaded"?"הקובץ כבר נמסר. בדקי את ההורדות לפני הפקה חדשה.":
          body.state==="expired"?"תוקף הקובץ פג. נדרשת הפקה חדשה.":"ההפקה נכשלה. יש לאשר מחדש."});
        return;
      }
      setSt({ k: "working", text: "מורידה קובץ…" });
      const d = await fetch(`/api/v1/exports/${id}/download`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: body.downloadToken }),
      });
      if (!d.ok) {
        setSt({ k: "error", text: "ההורדה נכשלה או שהקישור החד-פעמי פג. נסי שוב." });
        return;
      }
      const blob = await d.blob();
      confirmed.current=null;
      const name = /filename="([^"]+)"/.exec(d.headers.get("content-disposition") ?? "")?.[1] ?? `${payload.kind}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
      setSt({ k: "done", rows: Number(body.rowCount ?? 0), kind: payload.kind });
    } catch {
      setSt({ k: "error", text: "שגיאת רשת בזמן הכנת/הורדת הקובץ. לחצי על ניסיון חוזר." });
    }
  }

  const toggle = (list: string[], setList: (v: string[]) => void, k: string) =>
    setList(list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);

  const busy = st.k === "working";
  const retry=st.k==="error" && Boolean(confirmed.current);
  const canSubmit = /^[1-9][0-9]{0,5}$/.test(part) && (kind === "financial" ? finSheets.length > 0 : cols.length > 0);

  return (
    <div className="stack" style={{ gap: 14 }}>
      <fieldset id="ex-form" disabled={busy||st.k==="confirm"||retry} className="stack" style={{border:0,minWidth:0,padding:0}}>
      <legend className="sr-only">הגדרות ייצוא</legend>
      <div className="row" role="group" aria-label="סוג ייצוא" style={{ gap: 8 }}>
        <button
          type="button"
          aria-pressed={kind === "customers"}
          className={`btn btn--sm ${kind === "customers" ? "btn--primary" : "btn--ghost"}`}
          onClick={() => { setKind("customers"); setSt({ k: "idle" }); }}
        >
          ייצוא מתאמנות (XLSX)
        </button>
        <button
          type="button"
          aria-pressed={kind === "financial"}
          className={`btn btn--sm ${kind === "financial" ? "btn--primary" : "btn--ghost"}`}
          onClick={() => { setKind("financial"); setSt({ k: "idle" }); }}
        >
          ייצוא כספי (XLSX)
        </button>
      </div>

      {kind === "customers" ? (
        <div className="stack" style={{ gap: 12 }}>
          <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
            <div className="field">
              <label htmlFor="ex-quick">סינון מהיר</label>
              <select id="ex-quick" value={quick} onChange={e=>setQuick(e.target.value)} className="input">
                <option value="all">הכול</option><option value="attention">דורשות טיפול</option>
                <option value="ending">מסגרת מסתיימת</option><option value="inactive">לא פעילות</option>
              </select>
              <label htmlFor="ex-sort">מיון הייצוא</label>
              <select id="ex-sort" value={sort} onChange={e=>setSort(e.target.value)} className="input">
                <option value="name">שם</option><option value="last_activity">פעילות אחרונה</option>
                <option value="remaining_sessions">אימונים שנותרו</option><option value="expiry">סיום מסגרת</option>
              </select>
              <label htmlFor="ex-q">חיפוש</label>
              <input id="ex-q" className="input" value={custQuery} onChange={(e) => setCustQuery(e.target.value)} placeholder="שם / מייל / טלפון" />
            </div>
            <div className="field">
              <label htmlFor="ex-st">סטטוס</label>
              <select id="ex-st" className="input" value={custStatus} onChange={(e) => setCustStatus(e.target.value)}>
                <option value="">הכול</option>
                <option value="active">פעיל</option>
                <option value="frozen">מוקפא</option>
                <option value="onboarding">בהצטרפות</option>
                <option value="ended">הסתיים</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="ex-tr">מסלול</label>
              <select id="ex-tr" className="input" value={custTier} onChange={(e) => setCustTier(e.target.value)}>
                <option value="">הכול</option>
                <option value="basic">Basic</option>
                <option value="premium">Premium</option>
                <option value="personal">אישי</option>
                <option value="group">קבוצתי</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="ex-exp">מסתיים בתוך (ימים)</label>
              <input id="ex-exp" type="number" min="1" max="365" className="input" value={custExpiring} onChange={(e) => setCustExpiring(e.target.value)} placeholder="למשל 14" style={{ width: 110 }} />
            </div>
          </div>
          <fieldset className="ex-cols" data-require-one="">
            <legend>עמודות בקובץ המתאמנות</legend>
            {CUSTOMER_COLUMNS.map(([k, l]) => (
              <label key={k} className="ex-col">
                <input type="checkbox" checked={cols.includes(k)} onChange={() => toggle(cols, setCols, k)} />
                <span>{l}</span>
              </label>
            ))}
          </fieldset>
        </div>
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          <p className="meta">
            טווח תאריכים: <strong className="num">{formatShortDate(from)}</strong> עד <strong className="num">{formatShortDate(to)}</strong>
            {tier ? ` · מסלול: ${tier}` : " · כל המסלולים"}
          </p>
          <fieldset className="ex-cols" data-require-one="">
            <legend>גיליונות בדוח הכספי</legend>
            {FINANCIAL_SHEETS.map(([k, l]) => (
              <label key={k} className="ex-col">
                <input type="checkbox" checked={finSheets.includes(k)} onChange={() => toggle(finSheets, setFinSheets, k)} />
                <span>{l}</span>
              </label>
            ))}
          </fieldset>
        </div>
      )}

      <label htmlFor="ex-part">מספר חלק להורדה</label>
      <input id="ex-part" required step={1} type="number" min={1} max={999999} className="input" value={part} onChange={e=>setPart(e.target.value)} />
      <p className="meta">עד 500 רשומות בכל גיליון פירוט. התחילי בחלק 1 כדי לראות כמה חלקים זמינים. כל חלק נבדק בנפרד, ונתונים עשויים להשתנות בין הורדות. סיכום כספי מתייחס לתקופה כולה ואין לחבר סיכומים מחלקים שונים.</p>
      </fieldset>
      {st.k === "confirm" ? (
        <div className="banner banner--info row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <span>אישור ייצוא: {st.label}</span>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn--primary" onClick={() => runExport()}>אישור והורדה</button>
            <button type="button" className="btn btn--ghost" onClick={() => setSt({ k: "idle" })}>ביטול</button>
          </div>
        </div>
      ) : (
        <div className="row" style={{ alignItems: "center", gap: 10 }}>
          <button type="button" className="btn btn--primary" disabled={busy || retry} data-needs={canSubmit ? undefined : "ex-form"} onClick={requestConfirm}>
            <Icon name="download" />
            <span>{busy ? st.text : kind === "financial" ? "הכנת דוח כספי (XLSX)" : "הכנת רשימת מתאמנות (XLSX)"}</span>
          </button>
          {retry && (<>
            <button type="button" className="btn btn--quiet" onClick={runExport}>ניסיון חוזר</button>
            <button type="button" className="btn btn--quiet" onClick={()=>{confirmed.current=null;setSt({k:"idle"});}}>ביטול ניסיון חוזר</button></>
          )}
        </div>
      )}

      {st.k === "done" && (
        <p className="meta" role="status">
          הקובץ נשלח להורדה ({st.kind === "financial" ? `${st.rows} שורות` : `${st.rows} מתאמנות`}).
        </p>
      )}
      {st.k === "error" && <p className="banner banner--urgent" role="alert">{st.text}</p>}
    </div>
  );
}
