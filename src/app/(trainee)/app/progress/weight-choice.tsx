"use client";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { setWeightHidden } from "./actions";

/** Whether the trainee sees the weight on the progress page. Or sees it either way. */
export function WeightChoice({ hidden }: { hidden: boolean }) {
  const [off, setOff] = useState(hidden), [error, setError] = useState(""), [pending, start] = useTransition();
  return (
    <section className="panel stack-sm" aria-labelledby="wh-t">
      <h2 id="wh-t">הצגת המשקל</h2>
      <button type="button" role="switch" aria-checked={!off} aria-describedby="wh-d" className="switch" aria-disabled={pending} onClick={() => { if (!pending) start(async () => {
        setError("");
        const r = await attempt(() => setWeightHidden(!off));
        if (r.ok) setOff(!off); else setError(r.message);
      }); }}><span className="switch__track" aria-hidden="true" /><span>להציג את המשקל בדף ההתקדמות שלי</span></button>
      <p className="meta" id="wh-d">{off ? "המשקל לא מופיע כאן. " : ""}אור רואה את המשקל גם כשהוא מוסתר, והתזכורות נשארות כפי שהיא קבעה.</p>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
