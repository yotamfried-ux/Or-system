// B13/B14: maps an authorised export payload (built in the database from the same
// definitions as the owner screens) to workbook sheets. Money arrives as integer
// minor units and is written as numeric major units; unknown is never written as 0.
import { WAY, type Way } from "../lib/price";
import type { PoolClient } from "pg";
import { periodEnd } from "../lib/dates";
import { buildXlsx, type XlsxSheet } from "./xlsx";

type Row = Record<string, unknown>;
export interface ExportPayload {
  kind: "customers" | "financial" | "subject_access" | "business";
  sections?: Record<string, Row[] | null>;
  columns: string[];
  filters: Record<string, unknown>;
  snapshot_at: string;
  rows?: Row[];
  report?: {
    period: { from: string; to: string; time_zone: string };
    by_currency: Record<string, Record<string, number>>;
    unknown: Record<string, number>;
    payments: Row[];
    refunds: Row[];
    outstanding: Row[];
  };
}

const statusLabel: Record<string, string> = {
  active: "פעיל", frozen: "מוקפא", onboarding: "בהצטרפות", ended: "הסתיים",
};
const tierLabel: Record<string, string> = {
  basic: "Basic", premium: "Premium", personal: "אישי", group: "קבוצתי",
};
const methodLabel: Record<string, string> = {
  cash: "מזומן", bank_transfer: "העברה בנקאית", bit: "ביט", paybox: "פייבוקס",
  check: "צ'ק", card_external: "כרטיס (חיצוני)", other: "אחר",
};

const customerColumns: Record<string, { header: string; value: (r: Row) => string | number | boolean | null }> = {
  name: { header: "שם", value: (r) => (r.name as string | null) ?? "לא נרשם" },
  plan: { header: "מסלול", value: (r) => (r.plan_title as string | null) ?? tierLabel[r.tier as string] ?? "עוד אין מסגרת" },
  status: { header: "סטטוס", value: (r) => statusLabel[r.status as string] ?? String(r.status) },
  // The dates stay empty, and stay dates, for whoever has no membership yet.
  starts_on: { header: "תחילת המסגרת", value: (r) => (r.starts_on as string | null) ?? null },
  ends_on: { header: "סיום המסגרת", value: (r) => periodEnd((r.ends_on as string | null) ?? null, (r.ended_at as string | null) ?? null) },
  remaining_sessions: { header: "אימונים שנותרו", value: (r) => (r.remaining_sessions as number | null) ?? null },
  restricted: { header: "הגבלת הזמנות", value: (r) => Boolean(r.restricted) },
};

const END_NOTE = "היום שבו התקופה נגמרת, אחרי חידושים והקפאות. אם הליווי נסגר קודם, יום הסגירה.";
const quickLabel: Record<string, string> = { attention: "דורשות טיפול", ending: "מסגרת מסתיימת", inactive: "לא פעילות" };
/** The filters of the screen in words. What was searched for is not written into the file. */
function filterText(f: Record<string, unknown>): string {
  return [quickLabel[f.quick as string], f.query ? "חיפוש" : "", WAY[f.tier as Way] ?? tierLabel[f.tier as string], statusLabel[f.status as string],
    f.expiring_within_days ? `מסתיים בתוך ${f.expiring_within_days} ימים` : ""].filter(Boolean).join(", ") || "כל הרשימה";
}

const localTime = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso
    : new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" }).format(d);
};

const major = (minor: unknown): number => {
  if (typeof minor !== "number" || !Number.isSafeInteger(minor)) throw new Error("invalid_amount");
  return minor / 100;
};

const sectionLabel: Record<string, string> = {
  profile: "פרופיל", onboarding: "הצטרפות", memberships: "מנויים", payments: "תשלומים", charges: "חיובים", consents: "הסכמות",
  terms_signatures: "חתימות תקנון", health_declarations: "הצהרות בריאות", progress_metrics: "מדדים",
  protein_entries: "חלבון", checkins: "צ'ק-אין", pain_reports: "דיווחי כאב", exercise_notes: "הערות על תרגילים", workouts: "אימונים",
  chat_messages: "הודעות", media_files: "קבצים", privacy_requests: "בקשות פרטיות",
};

function subjectSheets(payload: ExportPayload): { sheets: XlsxSheet[]; rowCount: number } {
  const sheets: XlsxSheet[] = [];
  let rowCount = 0;
  for (const [section, rows] of Object.entries(payload.sections ?? {})) {
    const list = rows ?? [];
    const headers = [...new Set(list.flatMap((r) => Object.keys(r)))];
    rowCount += list.length;
    sheets.push({
      name: sectionLabel[section] ?? section,
      headers: headers.length ? headers : ["אין נתונים"],
      rows: list.map((r) => headers.map((h) => {
        const v = r[h];
        return v === null || v === undefined ? null : typeof v === "object" ? JSON.stringify(v) : (v as string | number | boolean);
      })),
    });
  }
  return { sheets, rowCount };
}

const workoutLabel: Record<string, string> = { completed: "בוצע", partial: "בוצע חלקית", in_progress: "התחיל ולא הסתיים", planned: "לא נרשם אימון" };
/** The three sheets of the business overview. The rows are the ones its figures are counted from. */
function businessSheets(payload: ExportPayload): { sheets: XlsxSheet[]; rowCount: number } {
  const data = payload.report as unknown as { clients?: Row[]; payments?: Row[]; workouts?: Row[] } | undefined;
  if (!data) throw new Error("invalid_payload");
  const owed = (r: Row) => (r.owed as { minor: number; currency: string }[] | null) ?? [];
  const other = (data.clients ?? []).some((r) => owed(r).some((o) => o.currency !== "ILS"));
  const build: Record<string, () => XlsxSheet> = {
    clients: () => ({ name: "מתאמנים", headers: ["שם", "מסלול", "מצב בסוף התקופה", "תחילת המסגרת", "סיום המסגרת", "אימונים שנותרו", "אימונים שבוצעו", "אימונים שמועדם עבר", "פתוח לתשלום היום (₪)", ...(other ? ["פתוח במטבע אחר"] : [])],
      rows: data.clients!.map((r) => [r.name as string, (r.plan as string | null) ?? tierLabel[r.tier as string] ?? "בלי מסגרת", r.active ? "פעיל" : "לא פעיל", (r.starts_on as string | null) ?? null, (r.until as string | null) ?? null,
        (r.remaining_sessions as number | null) ?? null, r.done as number, r.total as number, owed(r).filter((o) => o.currency === "ILS").reduce((n, o) => n + major(o.minor), 0),
        ...(other ? [owed(r).filter((o) => o.currency !== "ILS").map((o) => `${major(o.minor)} ${o.currency}`).join(", ") || null] : [])]) }),
    payments: () => ({ name: "תשלומים", headers: ["תאריך", "שם", "סוג", "סכום", "מטבע", "אמצעי", "מסלול", "אסמכתה", "תחילת המסגרת", "סיום המסגרת"],
      rows: data.payments!.map((r) => [r.on_date as string, r.name as string, r.kind === "refund" ? "החזר" : "תשלום", major(r.amount_minor), r.currency as string,
        methodLabel[r.method as string] ?? String(r.method), (r.plan as string | null) ?? null, (r.reference as string | null) ?? null, (r.starts_on as string | null) ?? null, (r.until as string | null) ?? null]) }),
    workouts: () => ({ name: "אימונים", headers: ["תאריך", "שם", "אימון", "מצב"],
      rows: data.workouts!.map((r) => [r.on_date as string, r.name as string, r.workout as string, workoutLabel[r.state as string] ?? String(r.state)]) }),
  };
  const sheets = payload.columns.map((c) => { if (!Object.hasOwn(build, c) || !data[c as keyof typeof data]) throw new Error("invalid_export_scope"); return build[c](); });
  return { sheets, rowCount: sheets.reduce((n, x) => n + x.rows.length, 0) };
}

export function payloadSheets(payload: ExportPayload): { sheets: XlsxSheet[]; rowCount: number } {
  if (payload.kind === "subject_access") return subjectSheets(payload);
  if (payload.kind === "customers") {
    const cols = payload.columns.filter((c) => c in customerColumns);
    if (cols.length !== payload.columns.length) throw new Error("invalid_export_scope");
    const rows = payload.rows ?? [];
    return {
      rowCount: rows.length,
      sheets: [
        {
          name: "לקוחות",
          headers: cols.map((c) => customerColumns[c].header),
          rows: rows.map((r) => cols.map((c) => customerColumns[c].value(r))),
        },
        {
          name: "פרטי הייצוא",
          headers: ["שדה", "ערך"],
          rows: [["נוצר בתאריך (שעון ישראל)", localTime(payload.snapshot_at)], ["מספר שורות", rows.length],
            ["סינון", filterText(payload.filters)], ...(cols.includes("ends_on") ? [["סיום המסגרת", END_NOTE]] : [])],
        },
      ],
    };
  }

  if (payload.kind === "business") return businessSheets(payload);

  const report = payload.report;
  if (!report) throw new Error("invalid_payload");
  const sheets: XlsxSheet[] = [];
  const wanted = new Set(payload.columns);
  if (wanted.has("summary")) {
    const rows: (string | number)[][] = [];
    for (const [currency, v] of Object.entries(report.by_currency)) {
      rows.push(
        [currency, "התקבל (ברוטו)", major(v.received_gross_minor)],
        [currency, "החזרים", major(v.refunded_minor)],
        [currency, "התקבל נטו לפני עלויות", major(v.net_received_minor)],
        [currency, "ערך חוזים שנחתמו בתקופה", major(v.contracted_minor)],
        [currency, "יתרה לגבייה — מנויים פעילים (צפוי)", major(v.outstanding_active_minor)],
        [currency, "יתרה לגבייה — מנויים שהסתיימו", major(v.outstanding_ended_minor)],
        [currency, "זיכוי ללקוחות", major(v.customer_credit_minor)],
      );
    }
    rows.push(["", "מנויים ללא מחיר רשום (לא ידוע)", report.unknown.memberships_without_price ?? 0]);
    rows.push(["", "תשלומים שלא שויכו למנוי", report.unknown.payments_not_linked_to_membership ?? 0]);
    rows.push(["", "יתרות לא ידועות — חידוש ללא מחיר", report.unknown.balances_unknown_renewal_price ?? 0]);
    rows.push(["", "יתרות לא ידועות — שינוי מסלול", report.unknown.balances_unknown_tier_change ?? 0]);
    sheets.push({ name: "סיכום", headers: ["מטבע", "מדד", "סכום"], rows });
  }
  if (wanted.has("payments")) {
    sheets.push({
      name: "תשלומים",
      headers: ["תאריך קבלה", "סכום", "מטבע", "אמצעי", "אסמכתא", "מזהה תשלום"],
      rows: report.payments.map((p) => [p.received_on as string, major(p.amount_minor), p.currency as string,
        methodLabel[p.method as string] ?? String(p.method), (p.external_reference as string | null) ?? "לא נרשם", p.id as string]),
    });
  }
  if (wanted.has("refunds")) {
    sheets.push({
      name: "החזרים",
      headers: ["תאריך החזר", "סכום", "מטבע", "מזהה תשלום"],
      rows: report.refunds.map((r) => [r.refunded_on as string, major(r.amount_minor), r.currency as string, r.payment_id as string]),
    });
  }
  if (wanted.has("outstanding")) {
    sheets.push({
      name: "יתרות פתוחות",
      headers: ["לקוח", "מסלול", "סטטוס מנוי", "מחיר חוזה", "שולם", "הוחזר", "יתרה", "מטבע"],
      rows: report.outstanding.map((o) => [(o.customer_name as string | null) ?? "לא נרשם", tierLabel[o.tier as string] ?? String(o.tier),
        String(o.membership_status), major(o.contracted_minor), major(o.paid_minor), major(o.refunded_minor),
        o.outstanding_minor == null ? "לא ידוע" : major(o.outstanding_minor), o.currency as string]),
    });
  }
  if (sheets.length !== wanted.size) throw new Error("invalid_export_scope");
  const rowCount = sheets.reduce((n,s)=>n+s.rows.length,0);
  return { sheets, rowCount };
}

export function buildExportWorkbook(payload: ExportPayload): { bytes: Uint8Array; rowCount: number } {
  const { sheets, rowCount } = payloadSheets(payload);
  return { bytes: buildXlsx(sheets), rowCount };
}

export function exportFilename(kind: string, createdAt: string): string {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(createdAt)?.[0] ?? "export";
  const label = kind === "financial" ? "financial" : kind === "subject_access" ? "my-data" : kind === "business" ? "business" : "customers";
  return `or-${label}-${day}.xlsx`;
}

type ServiceRpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;

// Server-side generation shared by business and subject-access exports.
export async function generateExport(rpc: ServiceRpc, jobId: string):
  Promise<{ ok: true; rowCount: number; downloadToken: string; expiresAt: string } | { ok: false; code: string; status: number }> {
  const payload = await rpc("export_payload_v1", { p_job_id: jobId });
  if (payload.error || !payload.data) {
    if((payload.error as {message?:string}|null)?.message==="stale_preview") {
      await rpc("fail_export_v1",{p_job_id:jobId,p_code:"stale_preview"});
      return {ok:false,code:"stale_preview",status:409};
    }
    await rpc("fail_export_v1", { p_job_id: jobId, p_code: "payload_unavailable" });
    return { ok: false, code: "export_failed", status: 503 };
  }
  let built: { bytes: Uint8Array; rowCount: number };
  try {
    built = buildExportWorkbook(payload.data as ExportPayload);
  } catch (error) {
    const code = error instanceof Error && error.message === "export_too_large" ? "export_too_large" : "generation_failed";
    await rpc("fail_export_v1", { p_job_id: jobId, p_code: code });
    return { ok: false, code, status: code === "export_too_large" ? 413 : 503 };
  }
  const ready = await rpc("complete_export_v1", {
    p_job_id: jobId, p_file_base64: Buffer.from(built.bytes).toString("base64"), p_row_count: built.rowCount,
  });
  if (ready.error || !ready.data) {
    await rpc("fail_export_v1", { p_job_id: jobId, p_code: "store_failed" });
    return { ok: false, code: "export_failed", status: 503 };
  }
  const data = ready.data as { download_token: string; expires_at: string };
  return { ok: true, rowCount: built.rowCount, downloadToken: data.download_token, expiresAt: data.expires_at };
}

export function pgServiceRpc(client: PoolClient): ServiceRpc {
  return async (fn, args) => {
    const operations = {
      export_payload_v1: ["select public.export_payload_v1($1) as data", [args.p_job_id]],
      fail_export_v1: ["select public.fail_export_v1($1,$2) as data", [args.p_job_id,args.p_code]],
      complete_export_v1: ["select public.complete_export_v1(p_job_id=>$1,p_file_base64=>$2,p_row_count=>$3) as data",
        [args.p_job_id,args.p_file_base64,args.p_row_count]],
    } as const;
    if (!Object.hasOwn(operations,fn)) throw new Error("unknown_export_operation");
    const [sql,values] = operations[fn as keyof typeof operations];
    await client.query("savepoint export_operation");
    try {
      const { rows } = await client.query<{ data: unknown }>(sql,[...values]);
      await client.query("release savepoint export_operation");
      return { data: rows[0]?.data ?? null, error: null };
    } catch (error) {
      await client.query("rollback to savepoint export_operation");
      await client.query("release savepoint export_operation");
      return { data: null, error };
    }
  };
}
