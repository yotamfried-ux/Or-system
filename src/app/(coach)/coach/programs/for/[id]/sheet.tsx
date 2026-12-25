"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/ui/icons";

/** One dialog that rises from the bottom of a phone. What it shows can change while it is open (a menu, then the picker). */
export function Sheet({ title, step, close, tall, children }: { title: React.ReactNode; step: string; close: () => void; tall?: boolean; children: React.ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null), from = useRef<Element | null>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);
  return <Dialog.Root open onOpenChange={(open) => { if (!open) close(); }}>
    <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className={`dialog dialog--sheet pp-sheet ${tall ? "pp-sheet--tall" : ""}`} dir="rtl" aria-describedby={undefined}
        onOpenAutoFocus={(e) => { from.current = document.activeElement; e.preventDefault(); heading.current?.focus({ preventScroll: true }); }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // The button that opened it may be gone by now (a deleted exercise). Then the focus goes to its workout.
          const key = (from.current as HTMLElement | null)?.dataset.k;
          const target = from.current?.isConnected ? from.current as HTMLElement : key ? document.querySelector<HTMLElement>(`[data-k="${key}"]`) : null;
          if (document.activeElement === document.body) (target ?? document.querySelector<HTMLElement>(".pp-day.is-current .pp-add") ?? document.querySelector<HTMLElement>(".pp-day.is-current input"))?.focus({ preventScroll: true });
        }}>
        <div className="pp-sheet__h"><Dialog.Title ref={heading} tabIndex={-1}>{title}</Dialog.Title>
          <Dialog.Close asChild><button type="button" className="pp-icb" aria-label="סגירה"><Icon name="x" /></button></Dialog.Close></div>
        {children}
      </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
