"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { archiveExercise, saveExercise } from "./actions";
import { Icon } from "@/components/ui/icons";

export type Ex = { id: string; revision: number; alternativesNA:boolean; name: string; nameEn: string; muscles:string; category: string; equipment: string[]; instructions: string; keyPoints: string; commonMistakes: string; notes: string; video: string; archived: boolean };

export function ExerciseEditor({ ex }: { ex?: Ex }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [open, setOpen] = useState(false);
  const fields = (ex?: Ex) => ({ name: ex?.name ?? "", nameEn: ex?.nameEn ?? "", muscles:ex?.muscles??"", category: ex?.category ?? "", equipment: ex?.equipment.join(", ") ?? "", instructions: ex?.instructions ?? "", keyPoints: ex?.keyPoints ?? "", commonMistakes: ex?.commonMistakes ?? "", notes: ex?.notes ?? "", video: ex?.video ?? "" });
  const [base,setBase] = useState(ex);
  const [id,setId] = useState("");
  const [v,setV] = useState(fields(ex));
  const [na,setNA] = useState(ex?.alternativesNA ?? false);
  const [conflict,setConflict] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  function toggle(next: boolean) {
    if (pending) return;
    if (next) {
      setBase(ex);
      setId(ex?.id ?? crypto.randomUUID());
      setV(fields(ex));
      setNA(ex?.alternativesNA ?? false);
      setConflict(false);
      setErr(null);
    }
    setOpen(next);
  }
  function submit(archive = false) {
    start(async () => {
      setErr(null);
      try {
        const r = archive && base
          ? await archiveExercise(base.id,!base.archived,base.revision)
          : await saveExercise({...v, id, revision:base?.revision ?? null, alternativesNA:na,
              video:v.video.trim() === (base?.video ?? "") ? null : v.video});
        if (!r.ok) {
          setErr(r.message);
          setConflict(r.code === "exercise_revision_conflict");
          return;
        }
        setOpen(false);
        router.refresh();
      } catch {
        setErr("לא התקבל אישור שמירה. אפשר לנסות שוב עם אותה טיוטה.");
      }
    });
  }
  const f = (k: keyof typeof v, label: string, area = false, ltr = false) => <div className="field"><label htmlFor={`ex-${k}-${ex?.id ?? "new"}`}>{label}</label>{area ? <textarea id={`ex-${k}-${ex?.id ?? "new"}`} className="textarea" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /> : <input id={`ex-${k}-${ex?.id ?? "new"}`} required={k === "name" || k === "category"} className="input" dir={ltr ? "ltr" : undefined} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}</div>;
  return (
    <Dialog.Root open={open} onOpenChange={toggle}>
      <Dialog.Trigger asChild>{ex ? <button className="btn btn--sm btn--quiet" aria-label={`עריכת ${ex.name}`}><Icon name="edit" size={16} />עריכה</button> : <button className="btn btn--primary"><Icon name="plus" />תרגיל חדש</button>}</Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>{ex ? `עריכת ${ex.name}` : "תרגיל חדש"}</Dialog.Title>
          <Dialog.Description className="muted">שינוי בתרגיל לא משנה תוכניות שכבר פורסמו; הוא חל על גרסאות הבאות.</Dialog.Description>
          <form className="stack" style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="ex-form-2">{f("name", "שם בעברית")}{f("nameEn", "שם באנגלית", false, true)}</div><div className="ex-form-2">{f("category", "אזור בגוף")}{f("equipment", "ציוד, מופרד בפסיקים")}</div>{f("muscles","שרירים פעילים")}{f("instructions", "איך מבצעים", true)}{f("keyPoints", "דגשים חשובים", true)}{f("commonMistakes", "טעויות נפוצות", true)}{f("video", "קישור לסרטון הדגמה (https://)", false, true)}{f("notes", "הערות פנימיות (רק את רואה)", true)}
            <label><input type="checkbox" checked={na} onChange={e=>setNA(e.target.checked)} /> אין צורך בחלופה לתרגיל הזה</label>
            {err && <p className="banner banner--urgent" role="alert">{err}</p>}
            <div className="dialog-actions">
              {conflict ? <button type="button" className="btn btn--primary" onClick={()=>window.location.reload()}>טעינת הגרסה העדכנית</button>
                : <button className="btn btn--primary" disabled={pending}>{pending ? "שומר…" : "שמירה"}</button>}
              {base && !conflict && <button type="button" className="btn btn--quiet" disabled={pending} onClick={() => submit(true)}>{base.archived ? "החזרה מהארכיון" : "העברה לארכיון"}</button>}
              <Dialog.Close asChild><button type="button" className="btn btn--ghost">ביטול</button></Dialog.Close></div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
