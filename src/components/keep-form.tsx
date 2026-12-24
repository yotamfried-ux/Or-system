"use client";
import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { attemptState, noAnswer } from "@/lib/attempt";
import { guideTo } from "@/components/required-guide";

/** `field` is the name of the control that has to be corrected; `go` is the address that shows the result. */
export type FormAnswer = { ok: true; text?: string; go?: string } | { ok: false; text: string; field?: string } | null;

/** A form that keeps everything typed when the server refuses it, and leads to the field that has to change. */
export function KeepForm({ action, children, submit, busy = "שומרת…", className = "btn btn--primary" }: {
  action: (form: FormData) => Promise<FormAnswer>; children: ReactNode; submit: string; busy?: string; className?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [answer, send, pending] = useActionState<FormAnswer, FormData>(
    attemptState<FormAnswer>((_, form) => action(form), () => ({ ok: false, text: noAnswer })), null);
  useEffect(() => {
    if (!answer) return;
    if (answer.ok) { if (answer.go) router.replace(answer.go); router.refresh(); return; }
    const field = answer.field ? ref.current?.elements.namedItem(answer.field) : null;
    if (field instanceof HTMLElement) guideTo(field, answer.text);
  }, [answer, router]);
  // Submitted by hand: a form with an action is emptied by React even when the server refuses it.
  return (
    <form ref={ref} className="stack" aria-busy={pending} onSubmit={(e) => {
      e.preventDefault();
      if (pending) return;
      const form = new FormData(e.currentTarget);
      startTransition(() => send(form));
    }}>
      {children}
      <button className={className} style={{ justifySelf: "start" }} disabled={pending}>{pending ? busy : submit}</button>
      {!pending && answer && !answer.ok && <p className="banner banner--urgent" role="alert">{answer.text}</p>}
      {!pending && answer?.ok && answer.text && <p className="banner banner--ok" role="status">{answer.text}</p>}
    </form>
  );
}
