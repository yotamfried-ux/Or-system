"use client";
import {Notice} from "@/components/collection/notice";
import type {CollectionNotice} from "@/server/collection";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { sendMessage } from "./actions";
import { MentionList, MentionPicker, MentionText, type Mention } from "./mentions";
import { MessageText } from "./message-text";
import { markRead, useLiveMessages } from "./live";
import { Icon } from "@/components/ui/icons";
import "./chat.css";

type Msg = { id: string; body: string; createdAt: string; mine: boolean; mentions?: Mention[] };
const TZ = "Asia/Jerusalem";
const hm = (iso: string) => new Intl.DateTimeFormat("he-IL", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
function dayLabel(key: string) {
  const today = dayKey(new Date().toISOString()); const y = new Date(); y.setDate(y.getDate() - 1);
  if (key === today) return "היום"; if (key === dayKey(y.toISOString())) return "אתמול";
  return new Intl.DateTimeFormat("he-IL", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(key + "T12:00:00Z"));
}

/** Messenger-style thread (Or: "יותר כמו וואטסאפ"): day separators, bubbles with the time inside, grouped runs, a pinned composer. */
export function ChatThread({ notice=null,relationshipId, messages, otherName, path, earlier, later, browsing, attached = [] }: {/** Chosen before the page opened, for an answer about one thing. */ attached?: Mention[]; notice?:CollectionNotice|null; earlier?:string;later?:string;browsing?:boolean; relationshipId: string; messages: Msg[]; otherName: string; path: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [chosen, setChosen] = useState<Mention[]>(attached);
  const [draft, setDraft] = useState(""); const [err, setErr] = useState<{ title: string } | null>(null);
  const retry = useRef<HTMLButtonElement>(null);
  // The id belongs to one text with its attachments. Sending the same message again never duplicates it; an edited text is another message.
  const [attemptOf, setAttemptOf] = useState<{ id: string; text: string } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const newest=messages.at(-1)?.id;
  useEffect(() => {
    // scrollIntoView on a trailing item also moves the page and the starting
    // point for Tab. Only scroll the message list, leaving the skip link first.
    const thread = list.current;
    if (thread) thread.scrollTop = thread.scrollHeight;
  }, [newest]);
  const asked = attached.length > 0;
  useEffect(() => { if (asked) document.getElementById("chat-body")?.focus({ preventScroll: true }); }, [asked]);
  useLiveMessages(newest, browsing);
  // Whatever is on the reader's screen has been read. A page left open in the background is read on return.
  useEffect(() => {
    const read = () => { if (!document.hidden) void markRead(relationshipId); };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [newest, relationshipId]);
  const send = () => {
    if (pending || !draft.trim()) return;
    const text = draft.trim();
    const refs = chosen.map(({ kind, id }) => ({ kind, id })), whole = JSON.stringify([text, refs]);
    const sending = attemptOf?.text === whole ? attemptOf : { id: crypto.randomUUID(), text: whole };
    setAttemptOf(sending);
    start(async () => {
      try {
        const result = await sendMessage(relationshipId, sending.id, text, refs);
        if (!result.ok) return setErr({ title: result.message });
        if (retry.current && document.activeElement === retry.current) document.getElementById("chat-body")?.focus({ preventScroll: true });
        setErr(null); setDraft(""); setChosen([]);
        setAttemptOf(null);
        if (browsing || asked) router.replace(path);
        else router.refresh();
      } catch {
        setErr({ title: "אין אישור שההודעה נשלחה" });
      }
    });
  };
  const workoutHref = (id: string) => path.startsWith("/app") ? `/app/workout/${id}` : `/coach/clients/${relationshipId}?tab=training&workout=${id}#record`;
  return (
    <div className="chat">
      <ol ref={list} className="chat__list" aria-label={`שיחה עם ${otherName}`} aria-live="polite">
        {earlier && <li className="chat__day"><Link className="btn btn--quiet" href={path+"?before="+earlier} scroll={false}>הודעות קודמות</Link></li>}
        {messages.length === 0 && !browsing && <li className="chat__empty">עוד אין הודעות. אפשר לפתוח בשאלה או בעדכון.</li>}
        {messages.map((m, i) => {
          const prev = messages[i - 1]; const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
          const run = !newDay && prev && prev.mine === m.mine;
          return (
            <Fragment key={m.id}>
              {newDay && <li className="chat__day" aria-hidden="true"><span>{dayLabel(dayKey(m.createdAt))}</span></li>}
              <li className={`chat__msg ${m.mine ? "is-mine" : ""} ${run ? "is-run" : ""}`}>
                <span className="sr-only">{m.mine ? "אני" : otherName}, {dayLabel(dayKey(m.createdAt))}:</span>
                <p><MessageText body={m.body} /></p>{!!m.mentions?.length && <MentionList items={m.mentions} workoutHref={workoutHref} />}<time dateTime={m.createdAt} className="num">{hm(m.createdAt)}</time>
              </li>
            </Fragment>
          );
        })}
        {browsing && <li className="row">
          {later && <Link className="btn btn--quiet" href={path+"?after="+later} scroll={false}>הודעות חדשות יותר</Link>}
          <Link className="btn btn--quiet" href={path} scroll={false}>לסוף השיחה</Link>
        </li>}
      </ol>
      <Notice notice={notice}><form className="chat__form" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {/* It stays while the message is sent again, so the writing line does not jump. A new object each time, so a second failure is said again. */}
        {err && <div className="chat__err"><div role="alert">{!pending && <><b>{err.title}</b><span>הטקסט נשמר כאן.</span></>}{pending && <span>שולחים שוב…</span>}</div>
          <button ref={retry} type="button" className="btn btn--sm btn--primary" aria-disabled={pending || !draft.trim()} onClick={send}>שליחה חוזרת</button></div>}
        {chosen.length > 0 && <ul className="chat__chosen" aria-label="מצורף להודעה">{chosen.map((x) => <li key={x.kind + x.id}>
          <button type="button" className="chat__ref" disabled={pending} onClick={() => setChosen(chosen.filter((c) => c !== x))}><MentionText x={x} /><Icon name="x" size={16} /><span className="sr-only">הסרה</span></button></li>)}</ul>}
        <MentionPicker relationshipId={relationshipId} chosen={chosen} onChange={setChosen} disabled={pending} />
        <label htmlFor="chat-body" className="sr-only">הודעה ל{otherName}</label>
        <textarea id="chat-body" className="chat__input" rows={1} readOnly={pending} maxLength={4000} value={draft} onChange={(e) => { setDraft(e.target.value); setErr(null); }} placeholder={chosen.some((x) => x.kind === "note") ? "תשובה להערה" : "כתיבת הודעה"}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <button className="chat__send" disabled={pending || !draft.trim()} aria-label={pending ? "שולחים…" : "שליחה"}><Icon name="send" /></button>
        {draft.length >= 4000 && <p role="status" className="chat__limit meta">הגעת לאורך המרבי, 4,000 תווים. אפשר להמשיך בהודעה נוספת.</p>}
      </form>
      <p className="chat__hint meta">Enter לשליחה · Shift+Enter לשורה חדשה</p></Notice>
    </div>
  );
}
