"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { Icon } from "@/components/ui/icons";
import { programSeen } from "./actions";
import { Said } from "@/components/ui/said";

export function ProgramReady({ ids }: { ids: string[] }) {
  const router = useRouter();
  const [problem, setProblem] = useState(""), [pending, start] = useTransition();
  return <section className="banner banner--info" aria-label="תוכנית אימון חדשה"><Icon name="info" size={18} /><div className="stack-sm">
    <p><b>התוכנית החדשה שלך מוכנה.</b> האימונים שאור קבעה מופיעים כאן ובתוכנית.</p>
    <div><button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => start(async () => {
      const r = await attempt(() => programSeen(ids));
      if (r.ok) router.refresh(); else setProblem(r.message);
    })}>הבנתי</button></div>
    <Said said={problem ? { ok: false, text: problem } : null} /></div></section>;
}
