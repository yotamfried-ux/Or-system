"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icons";

/** The rows behind a figure. It is part of the address, so the browser's back button closes it and a link opens it. */
export function DrillDialog({ from, close, title, sub, children }: { from: string; close: string; title: ReactNode; sub?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) router.push(close, { scroll: false }); }}>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog rp-dialog" dir="rtl" aria-describedby={undefined}
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).querySelector<HTMLElement>("h2")?.focus(); }}
          onCloseAutoFocus={(e) => { e.preventDefault(); document.querySelector<HTMLElement>(`[data-drill="${from}"]`)?.focus({ preventScroll: true }); }}>
          <div className="rp-dialog__head"><div><Dialog.Title tabIndex={-1}>{title}</Dialog.Title>{sub && <p>{sub}</p>}</div>
            <Dialog.Close asChild><button type="button" className="iconbtn" aria-label="סגירה"><Icon name="x" size={18} /></button></Dialog.Close></div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
