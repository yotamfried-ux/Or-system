"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useActionState, useState } from "react";
import { invite, type InviteState } from "./actions";
import { Icon } from "@/components/ui/icons";

export function InviteDialog({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [state, action, pending] = useActionState<InviteState, FormData>(invite, {});
  const [copied, setCopied] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild><button className="btn btn--primary"><Icon name="plus" />הזמנת מתאמנת</button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>הזמנת מתאמנת חדשה</Dialog.Title>
          {state.link ? (
            <div className="stack">
              <p className="banner banner--ok" role="status"><Icon name="check" />ההזמנה נוצרה עבור <bdi>{state.email}</bdi>.</p>
              <p className="muted">עוד לא אושר ספק לשליחת מיילים, ולכן ההזמנה לא נשלחה אוטומטית. העתיקי את הקישור ושלחי אותו בערוץ שסיכמת איתה. הקישור תקף לזמן מוגבל ומתאים רק לכתובת הזו.</p>
              <div className="field"><label htmlFor="inv-link">קישור הצטרפות</label><input id="inv-link" className="input ltr" readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} /></div>
              <div className="dialog-actions">
                <button className="btn btn--primary" onClick={async () => { await navigator.clipboard.writeText(state.link!); setCopied(true); }}><Icon name="link" />{copied ? "הקישור הועתק" : "העתקת הקישור"}</button>
                <Dialog.Close asChild><button className="btn btn--quiet">סגירה</button></Dialog.Close>
              </div>
            </div>
          ) : (
            <form action={action} className="stack" noValidate>
              <Dialog.Description className="muted">המתאמנת תצטרף עם כתובת המייל הזו בלבד. אחרי ההצטרפות היא תמלא פרטים, הצהרת בריאות ותקנון.</Dialog.Description>
              <div className="field">
                <label htmlFor="inv-email">אימייל של המתאמנת</label>
                <input id="inv-email" name="email" type="email" className="input ltr" autoComplete="off" required aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? "inv-err" : undefined} />
                {state.error && <p id="inv-err" className="error" role="alert"><Icon name="alert" size={16} />{state.error}</p>}
              </div>
              <div className="dialog-actions">
                <button className="btn btn--primary" disabled={pending}>{pending ? "יוצרת הזמנה…" : "יצירת הזמנה"}</button>
                <Dialog.Close asChild><button type="button" className="btn btn--quiet">ביטול</button></Dialog.Close>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
