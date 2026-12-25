"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { archiveExercise, saveExercise } from "./actions";
import { Icon } from "@/components/ui/icons";
import { lostUpload, refusedUpload, tooLarge } from "@/lib/send-media";

export type Ex = { id: string; revision: number; alternativesNA:boolean; name: string; nameEn: string; muscles:string; category: string; equipment: string[]; instructions: string; keyPoints: string; commonMistakes: string; notes: string; video: string; archived: boolean };

/** Stores a demonstration video. It becomes part of the exercise only when the exercise is saved with its address. */
async function upload(file: File): Promise<{ url: string } | { message: string }> {
  const body = new FormData();
  body.set("kind", "professional");
  body.set("file", file);
  try {
    const response = await fetch("/api/v1/media", { method: "POST", body });
    const url = response.ok ? (await response.json() as { url?: string }).url : undefined;
    return url ? { url } : { message: response.ok ? lostUpload : await refusedUpload(response) };
  } catch { return { message: lostUpload }; }
}

export function ExerciseEditor({ ex, canUpload }: { ex?: Ex; canUpload: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [open, setOpen] = useState(false);
  const fields = (ex?: Ex) => ({ name: ex?.name ?? "", nameEn: ex?.nameEn ?? "", muscles:ex?.muscles??"", category: ex?.category ?? "", equipment: ex?.equipment.join(", ") ?? "", instructions: ex?.instructions ?? "", keyPoints: ex?.keyPoints ?? "", commonMistakes: ex?.commonMistakes ?? "", notes: ex?.notes ?? "", video: ex?.video ?? "" });
  const [base,setBase] = useState(ex);
  const [id,setId] = useState("");
  const [v,setV] = useState(fields(ex));
  const [file,setFile] = useState<File | null>(null);
  const [preview,setPreview] = useState("");
  const [sending,setSending] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [conflict,setConflict] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);
  function choose(next: File | null) {
    const large = next && tooLarge(next.size, true);
    setErr(large || null);
    setFile(large ? null : next);
    // Opened as a video whatever the file says it is.
    setPreview(next && !large ? URL.createObjectURL(new Blob([next], { type: next.type === "video/webm" ? "video/webm" : "video/mp4" })) : "");
    if (picker.current && (large || !next)) picker.current.value = "";
  }
  function toggle(next: boolean) {
    if (pending) return;
    if (next) {
      setBase(ex);
      setId(ex?.id ?? crypto.randomUUID());
      setV(fields(ex));
      choose(null);
      setConflict(false);
      setErr(null);
    }
    setOpen(next);
  }
  function submit(archive = false) {
    start(async () => {
      setErr(null);
      try {
        let video = v.video;
        if (file && !archive) {
          setSending(true);
          const sent = await upload(file);
          setSending(false);
          if ("message" in sent) { setErr(sent.message); return; }
          // The file is stored. A save that fails after this point must not send it again.
          video = sent.url;
          setV(old => ({...old, video: sent.url}));
          choose(null);
        }
        const r = archive && base
          ? await archiveExercise(base.id,!base.archived,base.revision)
          : await saveExercise({...v, id, revision:base?.revision ?? null, alternativesNA:base?.alternativesNA ?? false,
              video:video.trim() === (base?.video ?? "") ? null : video});
        if (!r.ok) {
          setErr(r.message);
          setConflict(r.code === "exercise_revision_conflict");
          return;
        }
        setOpen(false);
        router.refresh();
      } catch {
        setSending(false);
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
            <div className="ex-form-2">{f("name", "שם בעברית")}{f("nameEn", "שם באנגלית", false, true)}</div><div className="ex-form-2">{f("category", "אזור בגוף")}{f("equipment", "ציוד, מופרד בפסיקים")}</div>{f("muscles","שרירים פעילים")}{f("instructions", "איך מבצעים", true)}{f("keyPoints", "דגשים חשובים", true)}{f("commonMistakes", "טעויות נפוצות", true)}
            <fieldset className="stack-sm" style={{ border: 0, margin: 0, padding: 0 }}>
              <legend style={{ fontWeight: 600, fontSize: 15, padding: 0, marginBottom: 8 }}>סרטון הדגמה</legend>
              {canUpload && <div className="file-pick">
                <input ref={picker} id={`ex-file-${ex?.id ?? "new"}`} className="file-pick__input" type="file" accept="video/mp4,video/quicktime,video/webm" aria-describedby={`ex-file-h-${ex?.id ?? "new"}`} onChange={e => choose(e.target.files?.[0] ?? null)} />
                <label htmlFor={`ex-file-${ex?.id ?? "new"}`} className="btn btn--sm btn--quiet"><Icon name="video" size={16} />{file ? "בחירת סרטון אחר" : "העלאת סרטון"}</label>
                {file ? <><span className="file-pick__name" dir="auto">{file.name}</span><button type="button" className="btn btn--sm btn--ghost" onClick={() => choose(null)}>ביטול הבחירה</button></>
                  : <span id={`ex-file-h-${ex?.id ?? "new"}`} className="meta">MP4, MOV או WebM, עד 24 מ״ב</span>}
              </div>}
              {preview ? <><video className="ex-video" src={preview} controls muted playsInline aria-label="תצוגה מקדימה של הסרטון שנבחר" /><p className="meta">הסרטון יעלה ויוצג למתאמנים אחרי השמירה.</p></>
                : f("video", canUpload ? "או קישור לסרטון (https://)" : "קישור לסרטון (https://)", false, true)}
            </fieldset>
            {f("notes", "הערות פנימיות (רק את רואה)", true)}
            {err && <p className="banner banner--urgent" role="alert">{err}</p>}
            <div className="dialog-actions">
              {conflict ? <button type="button" className="btn btn--primary" onClick={()=>window.location.reload()}>טעינת הגרסה העדכנית</button>
                : <button className="btn btn--primary" disabled={pending}>{pending ? sending ? "מעלה סרטון…" : "שומר…" : "שמירה"}</button>}
              {base && !conflict && <button type="button" className="btn btn--quiet" disabled={pending} onClick={() => submit(true)}>{base.archived ? "החזרה מהארכיון" : "העברה לארכיון"}</button>}
              <Dialog.Close asChild><button type="button" className="btn btn--ghost">ביטול</button></Dialog.Close></div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
