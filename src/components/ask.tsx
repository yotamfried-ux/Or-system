"use client";
import { useEffect, useId, useRef } from "react";

/** A question before something unusual or hard to undo, asked in place. Nothing happens until one of the answers is pressed. */
export function Ask({ title, children, yes, no, onYes, onNo, danger = false, busy = false }: {
  title: string; children?: React.ReactNode; yes: string; no: string; onYes: () => void; onNo: () => void; danger?: boolean; busy?: boolean;
}) {
  const id = useId(), box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus({ preventScroll: true }); box.current?.scrollIntoView({ block: "nearest" }); }, []);
  return (
    <div ref={box} role="alertdialog" aria-labelledby={id} aria-describedby={`${id}-d`} tabIndex={-1} className="ask stack-sm"
      onKeyDown={(e) => { if (e.key === "Escape" && !busy) { e.stopPropagation(); onNo(); } }}>
      <b id={id}>{title}</b>
      <div id={`${id}-d`} className="stack-sm">{children}</div>
      <div className="row">
        <button type="button" className={`btn btn--sm ${danger ? "btn--danger" : "btn--primary"}`} disabled={busy} onClick={onYes}>{yes}</button>
        <button type="button" className="btn btn--sm btn--quiet" disabled={busy} onClick={onNo}>{no}</button>
      </div>
    </div>
  );
}
