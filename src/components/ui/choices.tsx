"use client";
import { useId, useRef, useState, type ReactNode } from "react";
import { attempt } from "@/lib/attempt";
import type { ActionResult } from "@/lib/rpc";
import { useUndo } from "./undo-bar";
import "./choices.css";

export function Switch({ label, on, change }: { label: string; on: boolean; change: (on: boolean) => void }) {
  return <label className="sw"><span>{label}</span><input type="checkbox" role="switch" checked={on} onChange={(e) => change(e.target.checked)} /><span className="sw__track" aria-hidden="true" /></label>;
}

export function Choices<K extends string>({ legend, value, options, change }: { legend: string; value: K; options: readonly (readonly [K, string])[]; change: (value: K) => void }) {
  const name = useId();
  return <fieldset className="pick"><legend>{legend}</legend><div className="choices">
    {options.map(([key, label]) => <label key={key} className="choice"><input type="radio" name={name} checked={key === value} onChange={() => change(key)} /><span>{label}</span></label>)}
  </div></fieldset>;
}

/** What a choice means for the people it is about. */
export function See({ title = "כך זה ייראה למתאמנים", children }: { title?: string; children: ReactNode }) {
  return <div className="see"><b>{title}</b>{children}</div>;
}

/** Saves each choice at once, one after another, and offers to take it back. A refused choice returns to what is saved. */
export function useAutosave<T>(initial: T, save: (next: T, saved: T) => Promise<ActionResult<T>>) {
  const offer = useUndo();
  const [value, show] = useState(initial);
  const [error, setError] = useState("");
  const saved = useRef(initial), earlier = useRef(initial);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const store = async (next: T): Promise<ActionResult<T>> => {
    const r = await attempt(() => save(next, saved.current));
    if (r.ok) saved.current = r.data;
    return r;
  };
  /** Answers whether it was saved. */
  const change = (next: T): Promise<boolean> => {
    show(next); setError("");
    const done = line.current.then(async () => {
      const before = saved.current;
      const r = await store(next);
      if (!r.ok) { show(before); setError(r.message); return false; }
      show(r.data);
      earlier.current = before;
      offer({ text: "נשמר", undo: async () => {
        // A choice that is still on its way is the last one, although the line on the screen is about the one before it.
        await line.current;
        const back = await store(earlier.current);
        if (!back.ok) return back;
        show(back.data);
        return { ok: true, data: null };
      } });
      return true;
    });
    line.current = done;
    return done;
  };
  return { value, change, error: error && <p className="banner banner--urgent" role="alert">{error}</p> };
}
