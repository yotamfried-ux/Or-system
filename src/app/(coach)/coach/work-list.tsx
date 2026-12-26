"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import type { ActionResult } from "@/lib/rpc";
import type { HandledItem, QueueItem } from "@/lib/coach";
import { Icon } from "@/components/ui/icons";
import { useUndo } from "@/components/ui/undo-bar";
import { PainDialog } from "@/components/coach/pain-reply";
import { markHandled, reopen, waitUntilTomorrow } from "./actions";
import { Said } from "@/components/ui/said";

/** One thing that waits for the coach. It leaves the list with the press, and comes back with a reason when that is refused. */
export function WorkRow({ q, when }: { q: QueueItem; when: string }) {
  const router = useRouter(), undo = useUndo();
  const [gone, setGone] = useState(false), [error, setError] = useState("");
  const [pending, start] = useTransition();
  const ids = q.notificationIds;
  /** The row may still be mounted, only hidden: it has to come back too. */
  const restore = async () => {
    const r = await reopen(ids);
    if (r.ok) setGone(false);
    return r;
  };
  const act = (run: () => Promise<ActionResult<null>>, text: string) => {
    setGone(true); setError("");
    start(async () => {
      const r = await attempt(run);
      if (!r.ok) { setGone(false); setError(r.message); return; }
      undo({ text, undo: restore });
      router.refresh();
    });
  };
  return (
    <li className={q.urgent ? "is-urgent" : ""} hidden={gone}>
      <div>
        <div className="queue__who"><bdi>{q.who}</bdi>{q.urgent && <b><Icon name="alert" size={14} />דחוף</b>}</div>
        <div className="queue__what">{q.what}</div>
        {when && <div className="queue__when">{when}</div>}
      </div>
      <div className="queue__act row">
        {q.pain && <PainDialog pain={{ relationshipId: q.relationshipId, notificationId: ids[0], who: q.who, when, ...q.pain }}
          onClosed={() => { setGone(true); undo({ text: `הדיווח של ${q.who} סומן כטופל`, undo: restore }); }} />}
        <Link className={`btn btn--sm ${q.urgent && !q.pain ? "btn--strong" : "btn--quiet"}`} href={q.href}>{q.action}</Link>
        {ids.length > 0 && !q.urgent && !q.answer && <>
          <button type="button" className="btn btn--sm btn--ghost" disabled={pending} aria-label={`טופל${ids.length > 1 ? ` (${ids.length})` : ""}: ${q.who}`}
            onClick={() => act(() => markHandled(ids), `${q.who}: סומן כטופל`)}>{ids.length > 1 ? `טופל (${ids.length})` : "טופל"}</button>
          <button type="button" className="btn btn--sm btn--ghost" disabled={pending} aria-label={`מחר: ${q.who}`}
            onClick={() => act(() => waitUntilTomorrow(ids), `${q.who}: יחזור לרשימה מחר בבוקר`)}>מחר</button>
        </>}
      </div>
      <Said said={error ? { ok: false, text: error } : null} />
    </li>
  );
}

export function HandledList({ items }: { items: (HandledItem & { later: boolean })[] }) {
  const router = useRouter();
  const [pending, start] = useTransition(), [error, setError] = useState("");
  if (!items.length) return null;
  return (
    <details className="ct-done"><summary>טופלו או נדחו היום · <bdi className="num">{items.length}</bdi></summary>
      <ul>{items.map((x) => <li key={x.ids[0]}><span><bdi>{x.who}</bdi> · {x.what}{x.later && " · יחזור מחר"}</span>
        <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => start(async () => {
          setError("");
          const r = await attempt(() => reopen(x.ids));
          if (r.ok) router.refresh(); else setError(r.message);
        })}>החזרה לרשימה<span className="sr-only">: {x.who}, {x.what}</span></button></li>)}</ul>
      <Said said={error ? { ok: false, text: error } : null} />
    </details>
  );
}
