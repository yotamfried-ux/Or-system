"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useState, useTransition } from "react";
import { Icon } from "@/components/ui/icons";
import { Busy, SaidBar, type SaidText } from "@/components/ui/said";
import { downloadExport, type ExportRequest } from "@/lib/export-file";

const SHEETS = [["clients", "מתאמנים", "מסלול, תאריכים, אימונים ומה פתוח לתשלום"], ["payments", "תשלומים", "כל תשלום וכל החזר"], ["workouts", "אימונים", "כל אימון שמועדו עבר, ואם בוצע"]] as const;
const rowsText = (n: number) => n === 1 ? "שורה אחת" : `${n} שורות`;

/** One file for the period on the screen. Everything is chosen; the coach only takes off what she does not need. */
export function BusinessExport({ from, to, period }: { from: string; to: string; period: string }) {
  const [open, setOpen] = useState(false), [error, setError] = useState(""), [done, setDone] = useState("");
  const [sheets, setSheets] = useState<string[]>(SHEETS.map(([k]) => k));
  const [pending, start] = useTransition();
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (pending) return; setError(""); setDone(""); setOpen(next); }}>
      <Dialog.Trigger asChild><button type="button" className="btn btn--primary"><Icon name="download" size={18} />ייצוא לאקסל</button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog rp-dialog" dir="rtl">
          <Dialog.Title>ייצוא לאקסל</Dialog.Title>
          <Dialog.Description>{period}</Dialog.Description>
          <form className="stack-sm" noValidate onSubmit={(e) => {
            e.preventDefault(); setError(""); setDone("");
            if (!sheets.length) { setError("צריך לבחור לפחות דבר אחד."); return; }
            start(async () => {
              const r = await downloadExport({ kind: "business", filters: { from, to }, columns: SHEETS.map(([k]) => k as string).filter((k) => sheets.includes(k)) });
              if (r.ok) setDone(`הקובץ ירד, ${rowsText(r.rows)}.`); else setError(r.text);
            });
          }}>
            <fieldset className="rp-picks" disabled={pending}><legend className="sr-only">מה לכלול בקובץ</legend>
              {SHEETS.map(([k, label, about]) => <label key={k}><input type="checkbox" checked={sheets.includes(k)} onChange={() => setSheets(sheets.includes(k) ? sheets.filter((x) => x !== k) : [...sheets, k])} /><span><b>{label}</b><span>{about}</span></span></label>)}
            </fieldset>
            <p className="meta">כל נושא בגיליון נפרד. פרטי קשר ומידע רפואי לא נכללים.</p>
            {error && <p className="banner banner--urgent" role="alert">{error}</p>}
            <p role="status" className={done ? "banner banner--ok" : "sr-only"}>{done}</p>
            <div className="row"><button className="btn btn--primary" disabled={pending}><Icon name="download" size={18} />{pending ? "מכינה את הקובץ…" : "הורדת הקובץ"}</button>
              <Dialog.Close asChild><button type="button" className="btn btn--ghost" disabled={pending}>{done ? "סגירה" : "חזרה"}</button></Dialog.Close></div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The client list as it is filtered on the screen, in one press. */
export function ClientsExport({ filters }: { filters: ExportRequest["filters"] }) {
  const [said, say] = useState<SaidText>(null), close = useCallback(() => say(null), []);
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" className="btn btn--quiet" disabled={pending} onClick={() => start(async () => {
        say(null);
        const r = await downloadExport({ kind: "customers", filters, columns: ["name", "plan", "status", "starts_on", "ends_on", "remaining_sessions", "restricted"] });
        say({ ok: r.ok, text: r.ok ? (r.files > 1 ? `ירדו ${r.files} קבצים, ${rowsText(r.rows)}.` : `הרשימה ירדה, ${rowsText(r.rows)}.`) : r.text });
      })}><Icon name="download" /><Busy on={pending} busy="מכינה קובץ…">ייצוא לאקסל</Busy></button>
      <SaidBar said={said} close={close} />
    </>
  );
}
