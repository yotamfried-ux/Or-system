"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { answerMove, undoCalendar, type Outcome, type UndoRow } from "@/app/(coach)/coach/calendar/actions";
import { askNow, useMoveRequests, type MoveRequest } from "@/components/chat/live";
import { Icon } from "@/components/ui/icons";
import { attempt } from "@/lib/attempt";
import { SHOW_ITEM, itemHref } from "@/lib/calendar";
import { formatDate, formatTime } from "@/lib/dates";
import "./move-requests.css";

const when = (at: string) => <>{formatDate(at, { weekday: "long", day: "numeric", month: "numeric" })}, <bdi className="num">{formatTime(at)}</bdi></>;
const amount = (n: number) => n === 1 ? "בקשה אחת להעברת אימון" : `${n} בקשות להעברת אימון`;

/** Moved workouts that wait for the coach, on every page. It takes no focus and blocks nothing. Made small it stays a
 *  button, and it opens again with a new request and on the next visit, until everything is answered. */
export function MoveRequests() {
  const waiting = useMoveRequests();
  const [gone, setGone] = useState<string[]>([]), [small, setSmall] = useState(""), [said, setSaid] = useState<{ text: string; undo?: UndoRow[] } | null>(null);
  const [failed, setFailed] = useState<{ id: string; r: Exclude<Outcome, { ok: true }> } | null>(null);
  const [pending, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null), opener = useRef<HTMLButtonElement>(null), focus = useRef<"title" | "opener" | null>(null);
  const key = (m: MoveRequest) => `${m.id}:${m.revision}`;
  const list = waiting.filter((m) => !gone.includes(key(m)));
  const all = list.map(key), closed = all.length > 0 ? all.every((k) => small.includes(k)) : !said;
  // What was pressed is gone after an answer. The focus stays here instead of falling to the top of the page.
  useEffect(() => { const to = focus.current; focus.current = null; if (to === "title") title.current?.focus(); if (to === "opener") opener.current?.focus(); });

  const answer = (m: MoveRequest, approve: boolean, force = false) => { if (pending) return; setFailed(null); setSaid(null); start(async () => {
    const r = await attempt(() => answerMove(m.id, m.revision, approve, force));
    if (!r.ok) { setFailed({ id: m.id, r }); if (r.code === "PT409") askNow(); return; }
    focus.current = "title";
    setGone((g) => [...g, key(m)]);
    setSaid({ text: approve ? `המועד החדש של ${m.name} אושר.` : `האימון של ${m.name} חזר למועד הקודם.`, undo: r.data.undo.length ? r.data.undo : undefined });
    askNow();
  }); };
  const takeBack = () => start(async () => {
    const r = await attempt(() => undoCalendar(said!.undo!));
    focus.current = "title";
    setSaid(r.ok ? { text: "הבקשה חזרה לרשימה." } : { text: r.message });
    askNow();
  });
  const shrink = () => { focus.current = all.length ? "opener" : null; setSmall(all.join()); setSaid(null); setFailed(null); };

  return <>
    <p className="sr-only" role="status">{list.length ? `${amount(list.length)} ${list.length === 1 ? "מחכה" : "מחכות"} לאישור שלך` : ""}</p>
    {closed ? all.length > 0 && <button type="button" ref={opener} className="mvr-open" aria-expanded={false} onClick={() => { focus.current = "title"; setSmall(""); }}><Icon name="calendar" size={18} />{amount(list.length)}</button>
      : <section className="mvr" aria-labelledby="mvr-t">
        <div className="mvr__top"><h2 id="mvr-t" ref={title} tabIndex={-1}>{list.length ? amount(list.length) : "אין עוד בקשות"}</h2>
          <button type="button" className="iconbtn" aria-label={list.length ? "הקטנה, לטפל אחר כך" : "סגירה"} onClick={shrink}><Icon name={list.length ? "down" : "x"} size={18} /></button></div>
        {said && <div className="mvr__said" role="status"><span>{said.text}</span>{said.undo && <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={takeBack}>ביטול</button>}</div>}
        {list.length > 0 && <ul>{list.map((m) => <li key={m.id}>
          <b><bdi>{m.name}</bdi></b>
          <p>מ{when(m.was)}<br />ל{when(m.at)}</p>
          {failed?.id === m.id && <p className="banner banner--urgent" role="alert">{failed.r.message}</p>}
          <div className="row">
            <button type="button" className="btn btn--sm btn--primary" disabled={pending} onClick={() => answer(m, true)}>אישור<span className="sr-only"> · {m.name}</span></button>
            {failed?.id === m.id && failed.r.code === "busy" ? <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => answer(m, false, true)}>להחזיר בכל זאת</button>
              : <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => answer(m, false)}>לא לאשר<span className="sr-only"> · {m.name}</span></button>}
            <Link className="btn btn--sm btn--ghost" href={itemHref(m.id, m.at)} onClick={() => { shrink(); dispatchEvent(new CustomEvent(SHOW_ITEM, { detail: m.id })); }}>{failed?.id === m.id ? "בחירת מועד אחר" : "ללוח"}<span className="sr-only"> · {m.name}</span></Link>
          </div></li>)}</ul>}
      </section>}
  </>;
}
