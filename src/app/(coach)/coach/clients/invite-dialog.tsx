"use client";
import { askNow } from "@/components/chat/live";
import { attemptState, noAnswer } from "@/lib/attempt";
import * as Dialog from "@radix-ui/react-dialog";
import { useActionState, useEffect, useRef, useState } from "react";
import { invite, type InviteState } from "./actions";
import { Icon } from "@/components/ui/icons";
import Link from "next/link";

export function InviteDialog({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild><button className="btn btn--primary"><Icon name="plus" />הזמנת מתאמנת</button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>הזמנת מתאמנת חדשה</Dialog.Title>
          <InvitationForm />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// Mount inside the portal so closing the dialog discards the private link,
// validation state and clipboard feedback before the next invitation.
function InvitationForm() {
  const [state, action, pending] = useActionState<InviteState, FormData>(attemptState(invite, () => ({ error: noAnswer })), {});
  // A lead's address arrives in the fragment. The portal renders in the browser only.
  const [email, setEmail] = useState(() => typeof window === "undefined" ? "" : new URLSearchParams(window.location.hash.slice(1)).get("email") ?? "");
  const emailRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (state.error) emailRef.current?.focus(); else if (state.link) askNow(); }, [state]);

  return state.link ? (
    <InviteResult state={state} />
  ) : (
    <form action={action} className="stack" noValidate>
      <Dialog.Description className="muted">ההזמנה תישלח לכתובת הזו במייל, ורק איתה אפשר להצטרף. אחרי ההצטרפות היא תמלא פרטים, הצהרת בריאות ותקנון.</Dialog.Description>
      <div className="field">
        <label htmlFor="inv-email">אימייל של המתאמנת</label>
        <input ref={emailRef} value={email} onChange={event=>setEmail(event.target.value)} id="inv-email" name="email" type="email" className="input ltr" autoComplete="off" required aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? "inv-err" : undefined} />
        {state.error && <p id="inv-err" className="error" role="alert"><Icon name="alert" size={16} /><span>{state.error}{state.known && <> <Link href={state.known.href}><bdi>{state.known.name}</bdi></Link></>}</span></p>}
      </div>
      <div className="dialog-actions">
        <button className="btn btn--primary" disabled={pending}>{pending ? "שולחת הזמנה…" : "שליחת הזמנה"}</button>
        <Dialog.Close asChild><button type="button" className="btn btn--quiet">ביטול</button></Dialog.Close>
      </div>
    </form>
  );
}

/** The private link after an invitation was made. Shown inside a dialog. */
export function InviteResult({ state }: { state: InviteState }) {
  const [copyState, setCopyState] = useState<"idle"|"copied"|"denied">("idle");
  const linkRef = useRef<HTMLInputElement>(null);
  useEffect(() => { linkRef.current?.focus(); }, []);

  async function copyLink() {
    if (!state.link) return;
    try {
      await navigator.clipboard.writeText(state.link);
      setCopyState("copied");
    } catch {
      linkRef.current?.focus();
      linkRef.current?.select();
      setCopyState("denied");
    }
  }

  return (
    <div className="stack">
      <p className="banner banner--ok" role="status"><Icon name="check" /><span>{state.sent ? "ההזמנה נשלחה במייל אל" : "ההזמנה נוצרה עבור"} <bdi>{state.email}</bdi>.</span></p>
      <Dialog.Description className="muted">{state.sent ? "אין צורך לעשות עוד דבר. המתאמנת תבחר סיסמה מתוך המייל ותמשיך לשאלון. אם המייל לא הגיע, אפשר לשלוח לה גם את הקישור הזה, למשל בוואטסאפ." : "המייל לא נשלח הפעם. העתיקי את הקישור ושלחי אותו למתאמנת, למשל בוואטסאפ."} ההזמנה תקפה לשבוע ומתאימה רק לכתובת הזו.</Dialog.Description>
      <div className="field"><label htmlFor="inv-link">קישור הצטרפות</label><input ref={linkRef} id="inv-link" className="input ltr" readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} /></div>
      <div className="dialog-actions">
        <button className={`btn ${state.sent ? "btn--quiet" : "btn--primary"}`} onClick={copyLink}><Icon name="link" />העתקת הקישור</button>
        <Dialog.Close asChild><button className={`btn ${state.sent ? "btn--primary" : "btn--quiet"}`}>סגירה</button></Dialog.Close>
      </div>
      {copyState==="copied" && <p role="status">הקישור הועתק</p>}
      {copyState==="denied" && <p role="alert">לא ניתן להעתיק אוטומטית. אפשר להעתיק את הקישור המסומן ידנית.</p>}
    </div>
  );
}
