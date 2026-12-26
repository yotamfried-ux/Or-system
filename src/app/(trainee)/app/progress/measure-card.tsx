"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { readMeasuring } from "@/lib/device";
import { openSteps, type Round } from "@/lib/measuring";
import { METRICS } from "@/lib/measurements";

const never = () => () => {};

/** The one thing to do on the page. The texts come from the server; what was skipped or not saved yet is known only on this device. */
export function MeasureCard({ account, today, round, title, detail, next, reminders }: { account: string; today: string; round: Round; title: string; detail: string; /** When it is due again. */ next: string; reminders: boolean }) {
  const kept = useSyncExternalStore(never, () => JSON.stringify(readMeasuring(account, today)), () => "");
  const { skipped, typed } = kept ? JSON.parse(kept) as ReturnType<typeof readMeasuring> : { skipped: [], typed: null };
  const open = openSteps(round, skipped), begun = round.saved.length > 0 || skipped.length > 0;
  const waiting = typed && METRICS.find((m) => m.key === typed.key);
  const [head, text, button] = waiting ? [`${waiting.label}: המספר שהוקלד עוד לא נשמר`, "הוא מחכה במכשיר הזה.", "להמשיך"]
    : open.length && begun ? [open.length === 1 ? "נשארה מידה אחת" : `נשארו ${open.length} מידות`, round.saved.length ? "מה שכבר נמדד היום נשמר." : detail, "להמשיך"]
    : open.length ? [title, detail, "מדידה"]
    : !round.extra && !round.saved.length ? ["המדידה דולגה היום", "אפשר למדוד בכל זמן.", "מדידה"]
    : [reminders ? "המדידות מעודכנות" : "המדידות של היום נשמרו", next || detail, "מדידה נוספת"];
  const now = !!waiting || open.length > 0;
  return (
    <section className={`panel th-task pg-now ${now ? "is-due" : ""}`} aria-label="מה למדוד היום">
      <div><b>{head}</b><span className="meta">{text}</span></div>
      <Link className={`btn btn--sm ${now ? "" : "btn--quiet"}`} href="/app/progress?part=measure">{button}</Link>
    </section>
  );
}
