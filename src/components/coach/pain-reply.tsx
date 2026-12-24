"use client";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { attempt } from "@/lib/attempt";
import { sendMessage } from "@/components/chat/actions";
import { markPainSeen } from "@/app/(coach)/coach/clients/[id]/actions";
import { Icon } from "@/components/ui/icons";

export type PainAlert = { relationshipId: string; notificationId: string; who: string; notes: string; when?: string; about?: string | null; workoutHref?: string | null };

/** Answers a pain report and closes it. The message goes first: when it is refused, the report stays open and the text stays here. */
export function PainReply({ pain, onDone, onClosed }: { pain: PainAlert; onDone?: () => void; onClosed?: () => void }) {
  const router = useRouter(), id = useId();
  const [text, setText] = useState(""), [error, setError] = useState(""), [sent, setSent] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [pending, start] = useTransition();
  const [asked, setAsked] = useState("");
  const run = (send: boolean, close: boolean) => {
    const body = text.trim();
    if (send && !body) { setAsked("כתבי תשובה, או סמני כטופל בלי הודעה."); document.getElementById(id)?.focus(); return; }
    setError(""); setAsked("");
    start(async () => {
      if (send) {
        // One id for one text: pressing again after a lost answer never sends it twice.
        const message = sent?.text === body ? sent : { id: crypto.randomUUID(), text: body, ok: false };
        setSent(message);
        if (!message.ok) {
          const r = await attempt(() => sendMessage(pain.relationshipId, message.id, body));
          if (!r.ok) return setError(`${r.message} הדיווח נשאר פתוח.`);
          setSent({ ...message, ok: true });
        }
      }
      if (close) {
        const r = await attempt(() => markPainSeen(pain.relationshipId, pain.notificationId));
        if (!r.ok) return setError(`${send ? "ההודעה נשלחה, אבל הדיווח נשאר פתוח. " : ""}${r.message}`);
        onClosed?.();
      }
      onDone?.();
      router.refresh();
    });
  };
  return (
    <div className="pain-reply stack-sm">
      <div className="field"><label htmlFor={id}>תשובה ל<bdi>{pain.who}</bdi></label>
        <textarea id={id} className="textarea" rows={3} maxLength={4000} value={text} readOnly={pending} aria-invalid={asked ? true : undefined} aria-describedby={asked ? `${id}-e` : undefined}
          onChange={(e) => { setText(e.target.value); setAsked(""); }} />
        {asked && <p id={`${id}-e`} className="field__error" role="alert">{asked}</p>}
      </div>
      {error && <p className="banner banner--urgent" role="alert">{error}</p>}
      <div className="row">
        <button type="button" className="btn btn--sm btn--primary" disabled={pending} onClick={() => run(true, true)}>{pending ? "שולחת…" : "שליחה וסימון כטופל"}</button>
        <button type="button" className="btn btn--sm btn--quiet" disabled={pending || sent?.ok} onClick={() => run(true, false)}>{sent?.ok ? "ההודעה נשלחה" : "שליחה בלבד"}</button>
        <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => run(false, true)}>סימון כטופל בלי הודעה</button>
      </div>
    </div>
  );
}

/** The same, opened from a row of the work list. */
export function PainDialog({ pain, onClosed }: { pain: PainAlert; onClosed: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild><button type="button" className="btn btn--sm btn--strong">מענה לדיווח<span className="sr-only"> של {pain.who}</span></button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog dialog--sheet stack-sm" dir="rtl" aria-describedby={undefined}>
          <Dialog.Title><Icon name="alert" /> דיווח כאב · <bdi>{pain.who}</bdi></Dialog.Title>
          <p className="pain-reply__notes">״{pain.notes}״</p>
          <p className="meta">{pain.when}{pain.about && <> · {pain.workoutHref ? <Link href={pain.workoutHref}>{pain.about}</Link> : pain.about}</>}</p>
          <PainReply pain={pain} onDone={() => setOpen(false)} onClosed={onClosed} />
          <Dialog.Close asChild><button type="button" className="btn btn--sm btn--ghost">חזרה בלי לשנות</button></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
