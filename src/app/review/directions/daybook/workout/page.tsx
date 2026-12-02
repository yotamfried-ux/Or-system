"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { workout } from "@/review/fixtures";
import { Icon, Ring, href } from "../shared";

type S = { n: number; kg: string; reps: string; done: boolean };
const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export default function WorkoutPage() {
  const [ex, setEx] = useState<S[][]>(() => workout.exercises.map((e) => e.sets.map((s) => ({ n: s.n, kg: s.kg, reps: s.reps, done: s.state === "done" }))));
  const [last, setLast] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const [total, setTotal] = useState(0);
  const [running, setRunning] = useState(false);
  const [end, setEnd] = useState("");

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setLeft((l) => (l <= 1 ? 0 : l - 1)), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => { if (running && left === 0) setRunning(false); }, [left, running]);

  const cur = useMemo(() => {
    for (let i = 0; i < ex.length; i++) { const j = ex[i].findIndex((s) => !s.done); if (j >= 0) return { i, j }; }
    return null;
  }, [ex]);
  const doneN = ex.flat().filter((s) => s.done).length;
  const totalN = ex.flat().length;
  const restIdx = last ?? cur?.i ?? 0;
  const rest = workout.exercises[restIdx].rest;

  const patch = (i: number, j: number, p: Partial<S>) => setEx((a) => a.map((r, x) => x !== i ? r : r.map((s, y) => y === j ? { ...s, ...p } : s)));
  const toggle = (i: number, j: number) => { patch(i, j, { done: !ex[i][j].done }); setLast(i); };
  const start = () => { setTotal(rest); setLeft(rest); setRunning(true); };
  const reset = () => { setRunning(false); setLeft(0); setTotal(0); };

  return (
    <>
      <main className="db-wk" id="main">
        <header className="db-wk-top">
          <Link href={href("home")} className="db-btn is-ghost" aria-label="חזרה לבית"><Icon name="arrowStart" /></Link>
          <div style={{ flex: 1 }}>
            <p className="db-eyebrow">אימון פעיל</p>
            <h1 className="db-h2">{workout.title}</h1>
          </div>
        </header>

        <section aria-label="התקדמות" className="db-wk-prog">
          <div className="db-bar" role="progressbar" aria-valuemin={0} aria-valuemax={totalN} aria-valuenow={doneN} aria-label="סטים שבוצעו"><i style={{ width: `${(doneN / totalN) * 100}%` }} /></div>
          <strong><bdi>{doneN}/{totalN}</bdi></strong> <span className="db-muted db-small">סטים</span>
        </section>

        {workout.exercises.map((e, i) => {
          const prevSame = i > 0 && workout.exercises[i - 1].group === "superset" && e.group === "superset";
          const nextSame = i < workout.exercises.length - 1 && workout.exercises[i + 1].group === "superset" && e.group === "superset";
          return (
            <section key={e.name} className={`db-wex${cur?.i === i ? " is-active" : ""}`} aria-labelledby={`e${i}`}>
              <div className={`db-wgroup${e.group === "superset" ? " is-linked" : ""}`}>
                {e.group === "superset" ? <p className="db-wgroup-label"><Icon name="link" size={16} /> סופרסט {prevSame ? "· תרגיל שני: ממשיכות מיד מהתרגיל הקודם" : nextSame ? "· תרגיל ראשון: עוברות ישר לתרגיל הבא" : ""}</p> : null}
                <div className="db-wex-head">
                  <h2 className="db-h3" id={`e${i}`}>{e.name}</h2>
                  <p className="db-wex-prev">{e.previous}</p>
                  <p className="db-wex-prev">{e.rest > 0 ? <>מנוחה: <bdi>{e.rest}</bdi> שניות</> : "ללא מנוחה, ממשיכות לתרגיל הבא"}</p>
                </div>
                <ol>
                  {ex[i].map((s, j) => {
                    const isCur = cur?.i === i && cur.j === j;
                    return (
                      <li key={s.n} className={`db-set${s.done ? " is-done" : ""}${isCur ? " is-current" : ""}`} aria-current={isCur ? "step" : undefined}>
                        <span className="db-set-n"><span className="sr-only">סט </span><bdi>{s.n}</bdi></span>
                        <div className="db-field"><label className="db-label" htmlFor={`k${i}${j}`}>משקל (ק״ג)</label>
                          <input id={`k${i}${j}`} className="db-input" inputMode="decimal" value={s.kg} onChange={(ev) => patch(i, j, { kg: ev.target.value })} /></div>
                        <div className="db-field"><label className="db-label" htmlFor={`r${i}${j}`}>חזרות</label>
                          <input id={`r${i}${j}`} className="db-input" inputMode="numeric" value={s.reps} onChange={(ev) => patch(i, j, { reps: ev.target.value })} /></div>
                        <button type="button" className="db-btn" aria-pressed={s.done} onClick={() => toggle(i, j)}>
                          {s.done ? <><Icon name="check" size={18} /> בוצע</> : <>בוצע</>}
                        </button>
                      </li>
                    );
                  })}
                </ol>
                {cur?.i === i ? <p><span className="db-now-tag">עכשיו · סט <bdi>{ex[i][cur.j].n}</bdi></span></p> : null}
              </div>
            </section>
          );
        })}

        <section className="db-finish" aria-label="סיום אימון">
          <button type="button" className="db-btn is-primary is-lg" onClick={() => setEnd(`האימון נשמר כמלא · ${doneN} מתוך ${totalN} סטים`)}>סיום אימון מלא</button>
          <button type="button" className="db-btn" onClick={() => setEnd(`האימון נשמר כחלקי · ${doneN} מתוך ${totalN} סטים. גם זה נחשב.`)}>סיום חלקי</button>
          <p className="db-status" role="status" aria-live="polite">{end}</p>
        </section>
      </main>

      <section className="db-rest" aria-label="טיימר מנוחה">
        <div className="db-rest-in">
          <Ring value={total ? left / total : 0} size={56} stroke={6} tone="yellow" label={running ? `נותרו ${left} שניות` : "טיימר מנוחה"}>
            <span className="db-rest-time" style={{ fontSize: ".8125rem" }}><bdi>{left ? fmt(left) : "—"}</bdi></span>
          </Ring>
          <div className="db-rest-text" role="timer" aria-live="off">
            <strong>{running ? "מנוחה בעיצומה" : total && left === 0 ? "המנוחה הסתיימה" : "מנוחה בין סטים"}</strong>
            <span>{rest > 0 ? <>לפי {workout.exercises[restIdx].name} · <bdi>{rest}</bdi> שנ׳</> : "אין מנוחה אחרי תרגיל זה"}</span>
          </div>
          <button type="button" className="db-btn is-yellow" disabled={rest === 0 || running} onClick={start}><Icon name="play" size={16} /> התחלה</button>
          <button type="button" className="db-btn" onClick={reset} aria-label="איפוס טיימר"><Icon name="reset" size={18} /></button>
        </div>
      </section>
    </>
  );
}
