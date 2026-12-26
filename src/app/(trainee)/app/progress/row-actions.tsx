"use client";
import { attempt } from "@/lib/attempt";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Ask } from "@/components/ask";
import { guideTo } from "@/components/required-guide";
import { dateText, doubt, METRICS, parsed, refused, valueOf, type Known, type MetricKey, type MetricRow } from "@/lib/measurements";
import { amendMetrics, removeMetrics } from "./actions";

export type HistoryRow = MetricRow & { updated_at: string; note: string | null; /** There is a weight, and the trainee chose not to see it. */ secret?: boolean };

const fieldsOf = (row: HistoryRow): Record<string, string> => ({ date: row.measured_on, note: row.note ?? "",
  ...Object.fromEntries(METRICS.map((m) => [m.key, valueOf(row, m.key)?.toString() ?? ""])) });

/** Correcting or removing one day's measurement. */
export function RowActions({ row, near, today, hidden = false }: { row: HistoryRow; near: Partial<Record<MetricKey, Known>>; today: string; /** The weight is hidden: it is not in the form and stays as it is. */ hidden?: boolean }) {
  const fields = METRICS.filter((m) => !(hidden && m.key === "weight"));
  const router = useRouter(); const [pending, start] = useTransition();
  const [open, setOpen] = useState<"edit" | "remove" | null>(null);
  const [v, setV] = useState<Record<string, string>>({});
  const [doubts, setDoubts] = useState<string[]>([]);
  const [error, setError] = useState("");
  const day = dateText(row.measured_on), id = (k: string) => `e-${row.measured_on}-${k}`;
  const show = (what: "edit" | "remove") => { setV(fieldsOf(row)); setDoubts([]); setError(""); setOpen(what); };
  const set = (k: string, value: string) => { setV({ ...v, [k]: value }); setDoubts([]); };
  const run = (action: () => ReturnType<typeof removeMetrics>) => start(async () => {
    setError("");
    const r = await attempt(action);
    if (!r.ok) { setDoubts([]); setError(r.message); return; }
    setOpen(null); router.refresh();
  });
  const n = (k: MetricKey) => parsed(v[k], k);
  const save = () => {
    // Values the screen does not know about stay as they are.
    const circ = { ...(row.circumferences_cm as Record<string, number> | null) };
    for (const m of METRICS) if (m.unit === "ס״מ") { const x = n(m.key); if (x === null) delete circ[m.key]; else circ[m.key] = x; }
    run(() => amendMetrics(row.measured_on, row.updated_at, { date: v.date, weight: n("weight"), steps: n("steps"), bodyFat: n("bodyFat"), circumferences: circ, note: v.note }, hidden));
  };
  const submit = (e: React.FormEvent) => { e.preventDefault(); setError("");
    for (const m of fields) { const why = refused(m.key, n(m.key)); if (why) return guideTo(document.getElementById(id(m.key)), why); }
    if (!v.note.trim() && !row.secret && fields.every((m) => n(m.key) === null)) return guideTo(document.getElementById(id(fields[0].key)), "צריך להשאיר לפחות מדד אחד. כדי להסיר הכול, אפשר למחוק את המדידה");
    const found = fields.flatMap((m) => { const x = n(m.key); return x !== null && x !== valueOf(row, m.key) ? doubt(m.key, x, near[m.key]) ?? [] : []; });
    if (found.length) return setDoubts(found);
    save(); };
  return (
    <div className="row pg-rowacts">
      <button type="button" className="btn btn--sm btn--quiet" aria-label={`עריכה: המדידה מ־${day}`} onClick={() => show("edit")}>עריכה</button>
      <button type="button" className="btn btn--sm btn--ghost" aria-label={`מחיקה: המדידה מ־${day}`} onClick={() => show("remove")}>מחיקה</button>
      <Dialog.Root open={open !== null} onOpenChange={(o) => { if (!o && !pending) setOpen(null); }}>
        <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog" dir="rtl">
            {open === "remove" ? <>
              <Dialog.Title>למחוק את המדידה מ־{day}?</Dialog.Title>
              <Dialog.Description className="muted">כל הערכים של היום הזה יימחקו, גם אצל אור. אי אפשר לשחזר אותם.</Dialog.Description>
              {error && <p className="banner banner--urgent" role="alert" style={{ marginTop: 16 }}>{error}</p>}
              <div className="dialog-actions"><button type="button" className="btn btn--danger" disabled={pending} onClick={() => run(() => removeMetrics(row.measured_on, row.updated_at))}>{pending ? "מוחק…" : "מחיקת המדידה"}</button>
                <Dialog.Close asChild><button type="button" className="btn btn--quiet" disabled={pending}>להשאיר</button></Dialog.Close></div>
            </> : <>
              <Dialog.Title>עריכת המדידה מ־{day}</Dialog.Title>
              <Dialog.Description className="muted">מתקנים מה שצריך. שדה ריק מסיר את הערך.{row.secret && " המשקל מוסתר, והוא יישאר כפי שנשמר."}</Dialog.Description>
              <form className="stack" style={{ marginTop: 16 }} onSubmit={submit}>
                <div className="field"><label htmlFor={id("date")}>תאריך המדידה</label><input id={id("date")} type="date" className="input" required max={today} value={v.date ?? ""} onChange={(e) => set("date", e.target.value)} /></div>
                <div className="pg-two">{fields.map((m) => <div className="field" key={m.key}><label htmlFor={id(m.key)}>{m.label}{m.unit && m.unit !== "%" ? ` (${m.unit})` : ""}</label><input id={id(m.key)} className="input num" inputMode="decimal" autoComplete="off" value={v[m.key] ?? ""} onChange={(e) => set(m.key, e.target.value)} /></div>)}</div>
                <div className="field"><label htmlFor={id("note")}>תחושה כללית</label><textarea id={id("note")} className="textarea" rows={3} maxLength={1000} value={v.note ?? ""} onChange={(e) => set("note", e.target.value)} /></div>
                {error && <p className="banner banner--urgent" role="alert">{error}</p>}
                {doubts.length > 0 ? <Ask title="לשמור את המספר הזה?" yes="כן, לשמור" no="תיקון" onYes={save} onNo={() => setDoubts([])}>{doubts.map((d) => <p key={d}>{d}</p>)}</Ask>
                  : <div className="row"><button className="btn btn--primary" disabled={pending}>{pending ? "שומר…" : "שמירת התיקון"}</button>
                    <Dialog.Close asChild><button type="button" className="btn btn--quiet" disabled={pending}>ביטול</button></Dialog.Close></div>}
              </form>
            </>}
          </Dialog.Content></Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
