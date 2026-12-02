"use client";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "../ui";
import { workout } from "@/review/fixtures";

type SetState = "done" | "current" | "todo";

export function WorkoutStudy() {
  const [sets, setSets] = useState<{ n: number; kg: string; reps: string; state: SetState }[][]>(() => workout.exercises.map((e) => e.sets.map((s) => ({ ...s, state: s.state as SetState }))));
  const [rest, setRest] = useState({ seconds: workout.exercises[0].rest, left: workout.exercises[0].rest, running: false });

  useEffect(() => {
    if (!rest.running) return;
    const id = setInterval(() => setRest((r) => (r.left <= 1 ? { ...r, left: 0, running: false } : { ...r, left: r.left - 1 })), 1000);
    return () => clearInterval(id);
  }, [rest.running]);

  const done = useMemo(() => sets.flat().filter((s) => s.state === "done").length, [sets]);
  const total = sets.flat().length;

  function markDone(ei: number, si: number) {
    setSets((prev) => {
      const next = prev.map((ex) => ex.map((s) => ({ ...s })));
      next[ei][si].state = next[ei][si].state === "done" ? "todo" : "done";
      // the next undone set becomes current
      let found = false;
      for (const ex of next) for (const s of ex) {
        if (s.state === "current") s.state = "todo";
        if (!found && s.state === "todo") { s.state = "current"; found = true; }
      }
      return next;
    });
    const r = workout.exercises[ei].rest || 60;
    setRest({ seconds: r, left: r, running: false });
  }

  const mm = String(Math.floor(rest.left / 60)).padStart(2, "0");
  const ss = String(rest.left % 60).padStart(2, "0");

  return (
    <>
      <div className="w-top">
        <div className="w-top__inner">
          <a className="btn btn--quiet btn--sm" href="/review/directions/petal/home">חזרה</a>
          <div style={{ flex: 1, maxWidth: 360 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 600 }}>
              <span>{workout.title}</span><span className="num" aria-live="polite"><bdi>{done}/{total}</bdi> סטים</span>
            </div>
            <div className="progressbar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="התקדמות באימון"><span style={{ width: `${(done / total) * 100}%` }} /></div>
          </div>
        </div>
      </div>
      <main className="w-body">
        <p style={{ color: "var(--ink-2)", fontSize: 14 }}>מחקר עיצוב בלבד: הסימונים כאן לא נשמרים בשרת.</p>
        {workout.exercises.map((ex, ei) => (
          <section key={ex.name} className={`ex ${ex.group !== "regular" ? "ex--linked" : ""}`} aria-labelledby={`ex${ei}`}>
            <div className="ex__head">
              <div>
                {ex.group === "superset" && <span className="chip chip--info" style={{ marginBottom: 6 }}><Icon name="swap" size={14} />סופר-סט</span>}
                <h2 id={`ex${ei}`}>{ex.name}</h2>
                <p className="ex__prev num">{ex.previous}</p>
              </div>
            </div>
            <div className="set-labels" aria-hidden="true"><span>סט</span><span>ק״ג</span><span>חזרות</span><span>בוצע</span></div>
            {sets[ei].map((s, si) => (
              <div key={s.n} className={`set set--${s.state}`}>
                <span className="set__n num">{s.n}</span>
                <label className="sr-only" htmlFor={`kg${ei}${si}`}>משקל סט {s.n}</label>
                <input id={`kg${ei}${si}`} inputMode="decimal" defaultValue={s.kg} />
                <label className="sr-only" htmlFor={`rp${ei}${si}`}>חזרות סט {s.n}</label>
                <input id={`rp${ei}${si}`} inputMode="numeric" defaultValue={s.reps} />
                <button className="donebtn" aria-pressed={s.state === "done"} aria-label={`סט ${s.n} ${s.state === "done" ? "בוצע — לביטול" : "סימון כבוצע"}`} onClick={() => markDone(ei, si)}><Icon name="check" /></button>
              </div>
            ))}
            <div className="ex__tools">
              <button className="btn btn--quiet btn--sm"><Icon name="video" />סרטון הדגמה</button>
              <button className="btn btn--quiet btn--sm"><Icon name="swap" />חלופה או בונוס</button>
            </div>
          </section>
        ))}
        <div className="finish">
          <button className="btn btn--primary">סיום אימון</button>
          <button className="btn btn--quiet">סיום חלקי</button>
        </div>
      </main>
      <div className="timerbar" role="region" aria-label="טיימר מנוחה">
        <span className="timerbar__time" aria-live="off"><bdi>{mm}:{ss}</bdi></span>
        <span className="timerbar__label">מנוחה · <span className="num">{rest.seconds}</span> שנ׳ לפי התוכנית</span>
        <button className="btn btn--sm btn--zest" onClick={() => setRest((r) => ({ ...r, running: !r.running, left: r.left === 0 ? r.seconds : r.left }))}>
          <Icon name={rest.running ? "pause" : "play"} />{rest.running ? "עצירה" : "הפעלה"}
        </button>
        <button className="btn btn--sm" aria-label="איפוס טיימר" onClick={() => setRest((r) => ({ ...r, left: r.seconds, running: false }))}><Icon name="reset" /></button>
      </div>
    </>
  );
}
