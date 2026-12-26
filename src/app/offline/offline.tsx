"use client";
import { useCallback, useEffect, useState } from "react";
import { WorkoutScreen } from "@/app/(trainee)/app/workout/[id]/workout-screen";
import { Icon } from "@/components/ui/icons";
import { keptWorkout, type KeptWorkout } from "@/lib/device";
import { Said } from "@/components/ui/said";

const reachable = () => fetch("/robots.txt", { cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);

export function Offline() {
  const [kept, setKept] = useState<KeptWorkout | null>();
  const [trying, setTrying] = useState(false);
  const [failed, setFailed] = useState(false);
  const connect = useCallback(async () => {
    if (!await reachable()) return false;
    // A number that is still being typed is kept like any other before the page is replaced.
    (document.activeElement as HTMLElement | null)?.blur();
    // Opened at its own address, the screen has nothing to return to.
    if (location.pathname === "/offline") location.replace("/app"); else location.reload();
    return true;
  }, []);
  useEffect(() => {
    setKept(keptWorkout());
    const online = () => void connect();
    addEventListener("online", online);
    const again = window.setInterval(() => { if (navigator.onLine && !document.hidden) void connect(); }, 20_000);
    return () => { removeEventListener("online", online); clearInterval(again); };
  }, [connect]);
  const retry = async () => { setTrying(true); setFailed(false); if (!await connect()) { setTrying(false); setFailed(true); } };

  if (kept === undefined) return <p role="status">פותחים…</p>;
  const button = <button className={`btn ${kept ? "btn--quiet btn--sm" : "btn--primary"}`} disabled={trying} onClick={retry}>{trying ? "בודקים…" : "לנסות להתחבר"}</button>;
  const still = <Said said={failed ? { ok: false, text: "עדיין אין חיבור." } : null} />;

  if (kept && location.pathname === `/app/workout/${kept.workout.calendarWorkoutId}`)
    return <WorkoutScreen initial={kept.workout} healthNotice={kept.healthNotice}
      offline={<div className="banner banner--info"><Icon name="cloudOff" /><div className="stack-sm">
        <p>אין חיבור, והאימון נפתח מהמכשיר. אפשר להמשיך לסמן. הסטים יישלחו כשהחיבור יחזור.</p><div className="row">{button}{still}</div></div></div>} />;
  return (
    <div className="panel stack" style={{ maxWidth: 560, marginInline: "auto", width: "100%" }}>
      <h1 className="display" style={{ fontSize: 26, display: "flex", gap: 10, alignItems: "center" }}><Icon name="cloudOff" />אין חיבור לאינטרנט</h1>
      {kept ? <p>העמוד הזה ייפתח כשהחיבור יחזור. האימון שהתחיל שמור במכשיר, עם כל הסטים שסומנו, ואפשר להמשיך אותו גם עכשיו.</p>
        : <p>העמוד הזה ייפתח כשהחיבור יחזור. מה שכבר נשמר לא נמחק.</p>}
      {kept && <a className="btn btn--primary" style={{ justifySelf: "start" }} href={`/app/workout/${kept.workout.calendarWorkoutId}`}><Icon name="play" />חזרה לאימון</a>}
      <div className="row">{button}{still}</div>
    </div>
  );
}
