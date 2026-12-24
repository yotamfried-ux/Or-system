"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { sendMessage } from "@/components/chat/actions";
import { markHandled } from "../../actions";

/** A word about the workout, with the workout attached, and the row on Today is done. */
export function WorkoutReply({ relationshipId, workoutId, name, alerts, mention }: { relationshipId: string; workoutId: string; name: string; alerts: string[]; mention: boolean }) {
  const router = useRouter();
  const [text, setText] = useState(""), [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [sent, setSent] = useState<{ id: string; text: string } | null>(null);
  const [pending, start] = useTransition();
  const close = async () => alerts.length ? attempt(() => markHandled(alerts)) : { ok: true as const };
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim(), message = sent?.text === body ? sent : { id: crypto.randomUUID(), text: body };
    setNote(null); setSent(message);
    start(async () => {
      const r = await attempt(() => sendMessage(relationshipId, message.id, body, mention ? [{ kind: "workout", id: workoutId }] : []));
      if (!r.ok) return setNote({ ok: false, text: r.message });
      setText(""); setSent(null);
      const c = await close();
      setNote(c.ok ? { ok: true, text: "ההודעה נשלחה." } : { ok: false, text: `ההודעה נשלחה, אבל השורה נשארה ברשימה. ${c.message}` });
      router.refresh();
    });
  };
  return (
    <form className="stack-sm" onSubmit={send}>
      <div className="field"><label htmlFor="wr-reply">הודעה ל<bdi>{name}</bdi> על האימון</label>
        <textarea id="wr-reply" className="textarea" rows={2} required maxLength={4000} readOnly={pending} value={text} onChange={(e) => setText(e.target.value)} /></div>
      <div className="row"><button className="btn btn--sm btn--primary" disabled={pending}>{pending ? "שולחת…" : "שליחה"}</button>
        {alerts.length > 0 && <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => start(async () => {
          const c = await close(); setNote(c.ok ? { ok: true, text: "סומן שראית." } : { ok: false, text: c.message }); router.refresh();
        })}>ראיתי, בלי הודעה</button>}</div>
      {note && <p role={note.ok ? "status" : "alert"} className={note.ok ? "meta" : "banner banner--urgent"}>{note.text}</p>}
    </form>
  );
}
