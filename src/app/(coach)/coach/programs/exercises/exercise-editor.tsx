"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { archiveExercise, saveExercise } from "./actions";
import { Icon } from "@/components/ui/icons";

type Ex = { id: string; name: string; category: string; equipment: string[]; instructions: string; notes: string; archived: boolean };

export function ExerciseEditor({ ex }: { ex?: Ex }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [open, setOpen] = useState(false);
  const [v, setV] = useState({ name: ex?.name ?? "", category: ex?.category ?? "", equipment: ex?.equipment.join(", ") ?? "", instructions: ex?.instructions ?? "", notes: ex?.notes ?? "" });
  const [err, setErr] = useState<string | null>(null);
  const f = (k: keyof typeof v, label: string, area = false) => <div className="field"><label htmlFor={`ex-${k}-${ex?.id ?? "new"}`}>{label}</label>{area ? <textarea id={`ex-${k}-${ex?.id ?? "new"}`} className="textarea" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /> : <input id={`ex-${k}-${ex?.id ?? "new"}`} className="input" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}</div>;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>{ex ? <button className="btn btn--sm btn--quiet"><Icon name="edit" size={16} />עריכה</button> : <button className="btn btn--primary"><Icon name="plus" />תרגיל חדש</button>}</Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>{ex ? `עריכת ${ex.name}` : "תרגיל חדש"}</Dialog.Title>
          <Dialog.Description className="muted">שינוי בתרגיל לא משנה תוכניות שכבר פורסמו; הוא חל על גרסאות הבאות.</Dialog.Description>
          <form className="stack" style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); start(async () => { setErr(null); const r = await saveExercise({ id: ex?.id, ...v }); if (r.ok) { setOpen(false); router.refresh(); } else setErr(r.message); }); }}>
            {f("name", "שם")}{f("category", "אזור / קטגוריה")}{f("equipment", "ציוד, מופרד בפסיקים")}{f("instructions", "הוראות ביצוע", true)}{f("notes", "הערות פנימיות", true)}
            {err && <p className="banner banner--urgent" role="alert">{err}</p>}
            <div className="dialog-actions"><button className="btn btn--primary" disabled={pending}>{pending ? "שומרת…" : "שמירה"}</button>
              {ex && <button type="button" className="btn btn--quiet" disabled={pending} onClick={() => start(async () => { const r = await archiveExercise(ex.id, !ex.archived); if (r.ok) { setOpen(false); router.refresh(); } else setErr(r.message); })}>{ex.archived ? "החזרה מהארכיון" : "העברה לארכיון"}</button>}
              <Dialog.Close asChild><button type="button" className="btn btn--ghost">ביטול</button></Dialog.Close></div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
