"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { askNow } from "@/components/chat/live";
import { attempt } from "@/lib/attempt";
import { formatShortDate } from "@/lib/dates";
import { ConfirmDialog } from "@/components/coach/confirm-dialog";
import { cancelInvitation, inviteAgain, type InviteState } from "./actions";
import { InviteResult } from "./invite-dialog";

export type Invitation = { id: string; email: string | null; expiresAt: string; expired: boolean; returned: boolean };

/** Sent, and not used yet. */
export function Invitations({ items }: { items: Invitation[] }) {
  // Kept here: sending again replaces the row that was pressed. Until the new row is here nothing opens on the old one, because it would close by itself.
  const router = useRouter();
  const [again, setAgain] = useState<InviteState>({}), [reading, read] = useTransition();
  return (<>
    <section className="panel" id="invitations" aria-labelledby="inv-t">
      <h2 id="inv-t">הזמנות ממתינות · <bdi className="num">{items.length}</bdi></h2>
      {items.length ? <ul className="cl-inv__list">{items.map((x) => <Row key={x.id} x={x} old={reading} sent={(state) => { setAgain(state); read(() => router.refresh()); }} />)}</ul>
        : <p className="muted">אין הזמנות ממתינות. כל מי שהוזמן כבר הצטרף, או שעוד לא נשלחה הזמנה.</p>}
    </section>
    <Dialog.Root open={!!again.link} onOpenChange={() => setAgain({})}>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl"><Dialog.Title>נוצרה הזמנה חדשה</Dialog.Title><InviteResult state={again} /></Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>);
}

function Row({ x, old, sent }: { x: Invitation; old: boolean; sent: (state: InviteState) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const who = x.email ? <bdi>{x.email}</bdi> : "הזמנה שנמסרה בקישור";
  return (
    <li>
      <span><b>{who}</b><span className="meta">
        {x.expired ? <>פג תוקפה ב־<bdi className="num">{formatShortDate(x.expiresAt)}</bdi></> : <>ממתינה, בתוקף עד <bdi className="num">{formatShortDate(x.expiresAt)}</bdi></>}
        {x.returned && <span className="cl-inv__back"> · המייל לא הגיע. כדאי לבדוק את הכתובת</span>}
      </span></span>
      <span className="row">
        {/* Without a mailed message the address was not kept, so there is nowhere to send to. */}
        {x.email && <button type="button" className="btn btn--sm btn--quiet" disabled={pending || old}
          onClick={() => start(async () => { setError(""); const r = await attempt(() => inviteAgain(x.id)); if ("ok" in r) setError(r.message); else if (r.error) setError(r.error); else { sent(r); askNow(); } })}>
          {pending ? "שולחת…" : "שליחה שוב"}<span className="sr-only"> אל {x.email}</span></button>}
        <ConfirmDialog disabled={old} trigger={<>{x.expired ? "הסרה" : "ביטול"}<span className="sr-only"> ההזמנה {x.email && "של " + x.email}</span></>} className="btn btn--sm btn--ghost"
          title={x.expired ? "להסיר את ההזמנה מהרשימה?" : "לבטל את ההזמנה?"} confirm={x.expired ? "הסרה" : "ביטול ההזמנה"} busy="מבטלת…"
          run={() => cancelInvitation(x.id)} done={() => { router.refresh(); askNow(); }}>
          <p>{who}</p><p>{x.expired ? "הקישור כבר לא עובד. אפשר להזמין שוב בכל זמן." : "הקישור שנשלח יפסיק לעבוד מיד. אפשר להזמין שוב בכל זמן."}</p>
        </ConfirmDialog>
      </span>
      {error && <p className="banner banner--urgent" role="alert">{error}</p>}
    </li>
  );
}
