"use client";
import { useId, useState, useTransition, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { attempt } from "@/lib/attempt";

type Answer = { ok: boolean; message?: string };
/** Asks before an action that is hard to undo. The text says what will happen; a refusal is shown here and nothing closes. */
export function ConfirmDialog({ trigger, className = "btn btn--quiet", title, confirm, busy = "שומרת…", danger, agree, run, done, disabled, children }: {
  trigger: ReactNode; className?: string; title: ReactNode; confirm: string; busy?: string; danger?: boolean;
  /** A sentence that has to be ticked before the action works. */
  agree?: string;
  run: () => Promise<Answer>; done?: () => void; disabled?: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [agreed, setAgreed] = useState(false);
  const box = useId();
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (pending) return; setError(""); setAgreed(false); setOpen(next); }}>
      <Dialog.Trigger asChild><button type="button" className={className} disabled={disabled}>{trigger}</button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Description asChild><div className="stack-sm">{children}</div></Dialog.Description>
          {agree && <label><input id={box} type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> {agree}</label>}
          {error && <p className="banner banner--urgent" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className={`btn ${danger ? "btn--danger" : "btn--primary"}`} disabled={pending} data-needs={agree && !agreed ? box : undefined}
              onClick={() => start(async () => {
                setError("");
                const answer = await attempt(run);
                if (!answer.ok) return setError(answer.message ?? "הפעולה לא הושלמה.");
                setOpen(false); done?.();
              })}>{pending ? busy : confirm}</button>
            <Dialog.Close asChild><button type="button" className="btn btn--ghost" disabled={pending}>חזרה</button></Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
