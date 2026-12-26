"use client";
import { useEffect, useState } from "react";
import { Icon } from "./icons";

export type SaidText = { ok: boolean; text: string } | null;

/** What a press did, or why it did not. It never stands beside the button: it takes a line of its own under the form
 * or the row, so nothing that was pressed moves. Its place is there from the start, which is what makes it read aloud. */
export function Said({ said }: { said: SaidText }) {
  return <div className="said" role={said && !said.ok ? "alert" : "status"}>{said && <p key={said.text} className={said.ok ? "said__ok" : "said__no"}><Icon name={said.ok ? "check" : "alert"} size={16} /><span>{said.text}</span></p>}</div>;
}

/** The same for a button in a page header, where there is no line to take: a bar above the bottom of the screen.
 * A success leaves by itself after ten seconds, and longer while it is being used. A failure stays until it is closed. */
export function SaidBar({ said, close }: { said: SaidText; close: () => void }) {
  const [held, hold] = useState(false);
  useEffect(() => {
    if (!said?.ok || held) return;
    const timer = setTimeout(close, 10_000);
    return () => clearTimeout(timer);
  }, [said, held, close]);
  return (
    <div className="undo-region" role={said && !said.ok ? "alert" : "status"}>
      {said && <div className="undo-bar" onFocus={() => hold(true)} onBlur={() => hold(false)} onPointerEnter={() => hold(true)} onPointerLeave={() => hold(false)}>
        <Icon name={said.ok ? "check" : "alert"} size={18} /><span>{said.text}</span>
        <button type="button" className="undo-bar__x" aria-label="סגירת ההודעה" onClick={() => { hold(false); close(); }}><Icon name="x" size={18} /></button>
      </div>}
    </div>
  );
}

/** Two words for one button, as wide as the longer one, so its neighbours stay where they are while it works. */
export function Busy({ on, busy, children }: { on: boolean; busy: string; children: string }) {
  return <span className="busy"><span aria-hidden={on || undefined}>{children}</span><span aria-hidden={!on || undefined}>{busy}</span></span>;
}
