"use client";
import { useRef, useState } from "react";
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
  export_too_large: "הייצוא חורג ממגבלת 20,000 הרשומות. צמצמי את הסינון ונסי שוב.",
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
  customerMatchCount,
}: {
  from: string;
  to: string;
  tier: string;
  customerFilters?: { query?: string; status?: string; tier?: string; expiring_within_days?: number };
  customerMatchCount?: number;
}) {
  const [kind, setKind] = useState<"customers" | "financial">("customers");
  const [cols, setCols] = useState(CUSTOMER_COLUMNS.map(([k]) => k));
  const [finSheets, setFinSheets] = useState(FINANCIAL_SHEETS.map(([k]) => k));
  const [custStatus, setCustStatus] = useState(customerFilters.status ?? "");
  const [custTier, setCustTier] = useState(customerFilters.tier ?? tier ?? "");
  const [custQuery, setCustQuery] = useState(customerFilters.query ?? "");
  const [custExpiring, setCustExpiring] = useState(customerFilters.expiring_within_days ? String(customerFilters.expiring_within_days) : "");
  const [st, setSt] = useState<State>({ k: "idle" });

  function buildPayload() {
    if (kind === "financial") {
      const filters: Record<string, string | number> = { from, to };
      if (tier) filters.tier = tier;
      return { kind: "financial" as const, filters, columns: finSheets };
    }
    const filters: Record<string, string | number> = {};
    if (custQuery.trim()) filters.query = custQuery.trim();
    if (custStatus) filters.status = custStatus;
    if (custTier) filters.tier = custTier;
    if (custExpiring && Number(custExpiring) > 0) filters.expiring_within_days = Number(custExpiring);
    return { kind: "customers" as const, filters, columns: cols };
  }

  const lastJobId = useRef<string | null>(null);

  async function requestConfirm() {
    lastJobId.current = null;
    if (kind === "financial") {
      const scopeLabel = `דוח כספי לתקופה ${from} עד ${to}${tier ? ` (מסלול ${tier})` : ""} — ${finSheets.length} גיליונות`;
      setSt({ k: "confirm", kind, label: scopeLabel });
      return;
    }
    let matchCount = !custStatus && !custTier && !custQuery && !custExpiring ? customerMatchCount : undefined;
    try {
      const qs = new URLSearchParams({ mode: "count" });
      if (custQuery) qs.set("query", custQuery);
      if (custStatus) qs.set("status", custStatus);
      if (custTier) qs.set("tier", custTier);
      if (custExpiring) qs.set("expiring_within_days", custExpiring);
      const res = await fetch(`/api/v1/owner/customers?${qs.toString()}`);
      if (res.ok) {
        const j = await res.json();
        if (typeof j.total === "number") matchCount = j.total;
      }
    } catch {
      // Fall back to generic label if count preview is unreachable
    }
    const colNames = CUSTOMER_COLUMNS.filter(([k]) => cols.includes(k)).map(([, l]) => l).join(", ");
    const scopeLabel = `רשימת מתאמנות (${cols.length} עמודות: ${colNames}${matchCount !== undefined ? ` · ${matchCount} רשומות תואמות` : " · לפי המסננים שנבחרו"})`;
    setSt({ k: "confirm", kind, label: scopeLabel });
  }

  async function runExport(reuseJob = false) {
    const payload = buildPayload();
    setSt({ k: "working", text: "מכינה את קובץ ה-Excel בשרת…" });
    const id = reuseJob && lastJobId.current ? lastJobId.current : crypto.randomUUID();
    lastJobId.current = id;
    try {
      const r = await fetch("/api/v1/exports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, ...payload }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        const c = body?.error?.code ?? body?.code ?? "unknown";
        setSt({ k: "error", text: errText[c] ?? "הייצוא לא הושלם. נסי שוב." });
        return;
      }
      if (!body.downloadToken) {
        setSt({ k: "error", text: "הקובץ פג או לא מוכן להורדה. לחצי על ניסיון חוזר." });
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
      lastJobId.current = null;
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
  const canSubmit = kind === "financial" ? finSheets.length > 0 : cols.length > 0;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row" role="tablist" aria-label="סוג ייצוא" style={{ gap: 8 }}>
        <button
          type="button"
          role="tab"
          aria-selected={kind === "customers"}
          className={`btn btn--sm ${kind === "customers" ? "btn--primary" : "btn--ghost"}`}
          onClick={() => { setKind("customers"); setSt({ k: "idle" }); }}
        >
          ייצוא מתאמנות (XLSX)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={kind === "financial"}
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
          <fieldset className="ex-cols">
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
            טווח תאריכים: <strong className="num">{from}</strong> עד <strong className="num">{to}</strong>
            {tier ? ` · מסלול: ${tier}` : " · כל המסלולים"}
          </p>
          <fieldset className="ex-cols">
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

      {st.k === "confirm" ? (
        <div className="banner banner--info row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <span>אישור ייצוא: {st.label}</span>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn--primary" onClick={() => runExport(false)}>אישור והורדה</button>
            <button type="button" className="btn btn--ghost" onClick={() => setSt({ k: "idle" })}>ביטול</button>
          </div>
        </div>
      ) : (
        <div className="row" style={{ alignItems: "center", gap: 10 }}>
          <button type="button" className="btn btn--primary" disabled={!canSubmit || busy} onClick={requestConfirm}>
            <Icon name="download" />
            <span>{busy ? st.text : kind === "financial" ? "הכנת דוח כספי (XLSX)" : "הכנת רשימת מתאמנות (XLSX)"}</span>
          </button>
          {st.k === "error" && (
            <button type="button" className="btn btn--quiet" onClick={() => runExport(true)}>ניסיון חוזר</button>
          )}
        </div>
      )}

      {st.k === "done" && (
        <p className="meta" role="status">
          הקובץ הורד בהצלחה ({st.kind === "financial" ? `${st.rows} שורות תנועה` : `${st.rows} מתאמנות`}).
        </p>
      )}
      {st.k === "error" && <p className="banner banner--urgent" role="alert">{st.text}</p>}
    </div>
  );
}
