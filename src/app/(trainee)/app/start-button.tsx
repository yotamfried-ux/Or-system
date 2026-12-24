"use client";
import { attempt } from "@/lib/attempt";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { startWorkout } from "./actions";
import { Icon } from "@/components/ui/icons";

// Opening a session is a write: it happens only on this explicit action.
export function StartWorkoutButton({ calendarWorkoutId, resume }: { calendarWorkoutId: string; resume: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="stack-sm" style={{ justifyItems: "start" }}>
      <button className="btn btn--primary" disabled={pending} onClick={() => start(async () => {
        setError(null);
        const r = await attempt(() => startWorkout(calendarWorkoutId));
        if (r.ok) router.push(`/app/workout/${calendarWorkoutId}`); else setError(r.message);
      })}>
        <Icon name="play" />{pending ? "פותחת את האימון…" : resume ? "חזרה לאימון" : "התחלת אימון"}
      </button>
      {error && <p className="error" role="alert" style={{ color: "var(--urgent)", fontWeight: 600 }}>{error}</p>}
    </div>
  );
}
