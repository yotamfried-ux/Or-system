"use client";
import { useRef, useState } from "react";
import { Notice } from "@/components/collection/notice";
import { Icon } from "@/components/ui/icons";
import { attempt } from "@/lib/attempt";
import type { CollectionNotice } from "@/server/collection";
import type { ExerciseNote } from "@/lib/workout/load";
import { noteExercise } from "./actions";

export const NotesSent = ({ notes }: { notes: ExerciseNote[] }) => notes.length > 0 && <ul className="wk-notes" aria-label="הערות שנשלחו לאור">{notes.map((n) =>
  <li key={n.id}><p>{n.text}</p><span className="meta"><Icon name="check" size={14} />נשלח לאור</span></li>)}</ul>;

/** A few words to Or about one exercise, written where the exercise is. The draft stays until the server has it. */
export function NoteForm({ sessionId, itemId, name, notice, onSent, onClose }: { sessionId: string; itemId: string; name: string; notice: CollectionNotice | null; onSent: (n: ExerciseNote) => void; onClose: () => void }) {
  const [text, setText] = useState(""), [error, setError] = useState(""), [sending, setSending] = useState(false);
  // One id per text: sending the same note again never doubles it.
  const last = useRef<{ id: string; text: string } | null>(null);
  return <div className="wk-note"><Notice notice={notice}>
    <form className="stack-sm" onSubmit={async (e) => {
      e.preventDefault();
      if (sending) return;
      const body = text.trim();
      setError(""); setSending(true);
      if (last.current?.text !== body) last.current = { id: crypto.randomUUID(), text: body };
      const { id } = last.current;
      const r = await attempt(() => noteExercise(sessionId, itemId, body, id));
      setSending(false);
      if (r.ok) onSent(r.data); else setError(`${r.message} ההערה נשארה כאן.`);
    }}>
      <div className="field"><label htmlFor={`note-${itemId}`}>הערה לאור על התרגיל<span className="sr-only"> {name}</span></label>
        <textarea id={`note-${itemId}`} className="textarea" rows={2} required maxLength={1000} readOnly={sending} autoFocus placeholder="איך זה הרגיש?" value={text} onChange={(e) => setText(e.target.value)} /></div>
      {error && <p className="banner banner--urgent" role="alert">{error}</p>}
      <div className="row"><button className="btn btn--sm btn--primary" disabled={sending}>{sending ? "שולחים…" : "שליחת ההערה"}</button>
        <button type="button" className="btn btn--sm btn--quiet" disabled={sending} onClick={onClose}>ביטול</button></div>
    </form></Notice></div>;
}
