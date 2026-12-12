"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { archiveExercise, saveExercise, setExerciseVideo } from "./actions";
import { Icon } from "@/components/ui/icons";

export type Ex = { id: string; name: string; nameEn: string; muscles:string; category: string; equipment: string[]; instructions: string; keyPoints: string; commonMistakes: string; notes: string; video: string; archived: boolean };

export function ExerciseEditor({ ex }: { ex?: Ex }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [open, setOpen] = useState(false);
  const [v, setV] = useState({ name: ex?.name ?? "", nameEn: ex?.nameEn ?? "", muscles:ex?.muscles??"", category: ex?.category ?? "", equipment: ex?.equipment.join(", ") ?? "", instructions: ex?.instructions ?? "", keyPoints: ex?.keyPoints ?? "", commonMistakes: ex?.commonMistakes ?? "", notes: ex?.notes ?? "", video: ex?.video ?? "" });
  const [err, setErr] = useState<string | null>(null);
  const f = (k: keyof typeof v, label: string, area = false, ltr = false) => <div className="field"><label htmlFor={`ex-${k}-${ex?.id ?? "new"}`}>{label}</label>{area ? <textarea id={`ex-${k}-${ex?.id ?? "new"}`} className="textarea" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /> : <input id={`ex-${k}-${ex?.id ?? "new"}`} className="input" dir={ltr ? "ltr" : undefined} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}</div>;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>{ex ? <button className="btn btn--sm btn--quiet" aria-label={`עריכת ${ex.name}`}><Icon name="edit" size={16} />עריכה</button> : <button className="btn btn--primary"><Icon name="plus" />תרגיל חדש</button>}</Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>{ex ? `עריכת ${ex.name}` : "תרגיל חדש"}</Dialog.Title>
          <Dialog.Description className="muted">שינוי בתרגיל לא משנה תוכניות שכבר פורסמו; הוא חל על גרסאות הבאות.</Dialog.Description>
          <form className="stack" style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); start(async () => { setErr(null); const { video, ...fields } = v; const r = await saveExercise({ id: ex?.id, ...fields }); if (!r.ok) { setErr(r.message); return; } if (video.trim() !== (ex?.video ?? "")) { const rv = await setExerciseVideo(r.data.id, video); if (!rv.ok) { setErr(rv.message); return; } } setOpen(false); router.refresh(); }); }}>
            <div className="ex-form-2">{f("name", "שם בעברית")}{f("nameEn", "שם באנגלית", false, true)}</div><div className="ex-form-2">{f("category", "אזור בגוף")}{f("equipment", "ציוד, מופרד בפסיקים")}</div>{f("muscles","שרירים פעילים")}{f("instructions", "איך מבצעים", true)}{f("keyPoints", "דגשים חשובים", true)}{f("commonMistakes", "טעויות נפוצות", true)}{f("video", "קישור לסרטון הדגמה (https://)", false, true)}{f("notes", "הערות פנימיות (רק את רואה)", true)}
            {err && <p className="banner banner--urgent" role="alert">{err}</p>}
            <div className="dialog-actions"><button className="btn btn--primary" disabled={pending}>{pending ? "שומר…" : "שמירה"}</button>
              {ex && <button type="button" className="btn btn--quiet" disabled={pending} onClick={() => start(async () => { const r = await archiveExercise(ex.id, !ex.archived); if (r.ok) { setOpen(false); router.refresh(); } else setErr(r.message); })}>{ex.archived ? "החזרה מהארכיון" : "העברה לארכיון"}</button>}
              <Dialog.Close asChild><button type="button" className="btn btn--ghost">ביטול</button></Dialog.Close></div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
