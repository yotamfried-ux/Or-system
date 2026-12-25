"use client";
import { useState } from "react";
import { attempt } from "@/lib/attempt";
import { chooseReminders } from "@/server/reminder-actions";
import { Switch } from "@/components/ui/choices";

export function ReminderChoice({ on }: { on: boolean }) {
  const [now, setNow] = useState(on);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  return <div className="stack-sm">
    <Switch label="לקבל תזכורות במייל" on={now} change={async (next) => {
      setNow(next); setSaid(null);
      const r = await attempt(() => chooseReminders(next));
      if (!r.ok) setNow(!next);
      setSaid(r.ok ? { ok: true, text: next ? "נשמר. התזכורות יגיעו במייל." : "נשמר. לא יגיעו תזכורות במייל." } : { ok: false, text: r.message });
    }} />
    <p className="meta">כשאור מזיזה או מבטלת אימון מגיע מייל גם בלי תזכורות, כדי שהמועד החדש לא יתפספס.</p>
    {said && <p className={`banner ${said.ok ? "banner--ok" : "banner--urgent"}`} role={said.ok ? "status" : "alert"}>{said.text}</p>}
  </div>;
}
