"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { sendMessage } from "./actions";
import { Icon } from "@/components/ui/icons";
import "./chat.css";

type Msg = { id: string; body: string; createdAt: string; mine: boolean };
const t = (iso: string) => new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export function ChatThread({ relationshipId, messages, otherName, path }: { relationshipId: string; messages: Msg[]; otherName: string; path: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [draft, setDraft] = useState(""); const [err, setErr] = useState<string | null>(null);
  const [msgId, setMsgId] = useState(() => crypto.randomUUID());
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length]);
  return (
    <div className="chat">
      <ol className="chat__list" aria-label={`שיחה עם ${otherName}`} aria-live="polite">
        {messages.length === 0 && <li className="chat__empty">עוד אין הודעות. אפשר לפתוח בשאלה או בעדכון.</li>}
        {messages.map((m) => (
          <li key={m.id} className={`chat__msg ${m.mine ? "is-mine" : ""}`}>
            <span className="sr-only">{m.mine ? "את:" : `${otherName}:`}</span>
            <p>{m.body}</p><time dateTime={m.createdAt} className="num">{t(m.createdAt)}</time>
          </li>
        ))}
        <li ref={end} aria-hidden="true" />
      </ol>
      <form className="chat__form" onSubmit={(e) => { e.preventDefault(); if (!draft.trim()) return; setErr(null);
        start(async () => { const r = await sendMessage(relationshipId, msgId, draft, path); if (r.ok) { setDraft(""); setMsgId(crypto.randomUUID()); router.refresh(); } else setErr(r.message); }); }}>
        <label htmlFor="chat-body" className="sr-only">הודעה ל{otherName}</label>
        <textarea id="chat-body" className="textarea chat__input" rows={2} maxLength={4000} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`הודעה ל${otherName}`}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }} />
        <button className="btn btn--primary" disabled={pending || !draft.trim()}><Icon name="send" />{pending ? "שולחת…" : "שליחה"}</button>
        {err && <p role="alert" className="chat__err">{err} הטיוטה נשמרה כאן; אפשר לנסות שוב.</p>}
      </form>
    </div>
  );
}
