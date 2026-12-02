"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./icons";

type S = { n: number; kg: string; reps: string; state: "done" | "current" | "todo" };
type E = { name: string; group: "regular" | "superset"; rest: number; previous: string; sets: S[] };
type W = { title: string; exercises: E[] };
type V = { kg: string; reps: string; done: boolean };

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function WorkoutView({ workout }: { workout: W }) {
  const [vals, setVals] = useState<Record<string, V>>(() => {
    const o: Record<string, V> = {};
    workout.exercises.forEach((e, ei) => e.sets.forEach((s, si) => { o[`${ei}-${si}`] = { kg: s.kg, reps: s.reps, done: s.state === "done" }; }));
    return o;
  });
  const [finished, setFinished] = useState<null | "full" | "partial">(null);

  const flat = useMemo(() => workout.exercises.flatMap((e, ei) => e.sets.map((_, si) => `${ei}-${si}`)), [workout]);
  const doneCount = flat.filter((k) => vals[k].done).length;
  const currentKey = flat.find((k) => !vals[k].done) ?? null;
  const curEi = currentKey ? Number(currentKey.split("-")[0]) : -1;

  // Recommended rest: the current exercise's rest, or the next one in a superset when it is 0.
  const restFor = (ei: number) => {
    if (ei < 0) return 0;
    for (let i = ei; i < workout.exercises.length; i++) {
      if (workout.exercises[i].rest > 0) return workout.exercises[i].rest;
      if (workout.exercises[i].group !== "superset") break;
    }
    return 0;
  };
  const planned = restFor(curEi);

  // Manual rest timer: never starts by itself.
  const [endAt, setEndAt] = useState<number | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const total = useRef(planned);
  useEffect(() => {
    if (endAt === null) return;
    const tick = () => {
      const r = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setLeft(r);
      if (r === 0) { setEndAt(null); setOver(true); }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endAt]);
  const running = endAt !== null;
  const start = () => { if (!planned) return; total.current = planned; setOver(false); setLeft(planned); setEndAt(Date.now() + planned * 1000); };
  const reset = () => { setEndAt(null); setLeft(null); setOver(false); };
  const shown = running || over ? left ?? 0 : planned;
  const pct = running ? Math.round(((total.current - shown) / total.current) * 100) : over ? 100 : 0;

  const set = (k: string, p: Partial<V>) => setVals((v) => ({ ...v, [k]: { ...v[k], ...p } }));

  // consecutive superset exercises share one linked block
  const blocks: { ei: number[]; superset: boolean }[] = [];
  workout.exercises.forEach((e, ei) => {
    const last = blocks[blocks.length - 1];
    if (e.group === "superset" && last?.superset) last.ei.push(ei);
    else blocks.push({ ei: [ei], superset: e.group === "superset" });
  });

  const exercise = (ei: number) => {
    const e = workout.exercises[ei];
    return (
      <section key={ei} className="t-wex" aria-labelledby={`wx${ei}`}>
        <div className="t-wex__head">
          <h3 id={`wx${ei}`} className="t-wex__name">{e.name}</h3>
          <p className="t-wex__prev"><Icon name="clock" size={16} /> <bdi>{e.previous}</bdi></p>
          <p className="t-wex__rest">{e.rest > 0 ? <>מנוחה אחרי כל סט: <bdi className="ltr">{fmt(e.rest)}</bdi></> : "בלי מנוחה, ישר לתרגיל הבא"}</p>
        </div>
        <ol className="t-sets">
          {e.sets.map((s, si) => {
            const k = `${ei}-${si}`; const v = vals[k]; const cur = k === currentKey;
            return (
              <li key={k} className={`t-set${v.done ? " is-done" : ""}${cur ? " is-current" : ""}`} aria-current={cur ? "step" : undefined}>
                <span className="t-set__n"><span className="sr-only">סט </span>{s.n}</span>
                <div className="t-field t-set__f">
                  <label htmlFor={`kg${k}`}>ק״ג</label>
                  <input id={`kg${k}`} inputMode="decimal" value={v.kg} onChange={(ev) => set(k, { kg: ev.target.value })} aria-label={`סט ${s.n}, ק״ג`} />
                </div>
                <div className="t-field t-set__f">
                  <label htmlFor={`rp${k}`}>חזרות</label>
                  <input id={`rp${k}`} inputMode="numeric" value={v.reps} onChange={(ev) => set(k, { reps: ev.target.value })} aria-label={`סט ${s.n}, חזרות`} />
                </div>
                <button type="button" className="t-done" aria-pressed={v.done} onClick={() => set(k, { done: !v.done })} aria-label={`בוצע, סט ${s.n} של ${e.name}`}>
                  <span className="t-done__box"><Icon name="check" size={18} /></span><span>בוצע</span>
                </button>
                {cur && <p className="t-set__now"><Icon name="bolt" size={14} filled /> הסט הנוכחי</p>}
              </li>
            );
          })}
        </ol>
      </section>
    );
  };

  return (
    <div className="t-wo">
      <header className="t-wo__head">
        <Link href="/review/directions/tempo/home" className="t-btn t-btn--ghost t-btn--onink"><Icon name="arrow" size={18} /> יציאה</Link>
        <div>
          <p className="t-eyebrow t-eyebrow--lime">אימון פעיל</p>
          <h1 className="t-display">{workout.title}</h1>
        </div>
        <div className="t-wo__prog">
          <p className="t-wo__count"><bdi className="ltr">{doneCount}<span>/{flat.length}</span></bdi> <small>סטים</small></p>
          <div className="t-track t-track--sm" role="progressbar" aria-valuemin={0} aria-valuemax={flat.length} aria-valuenow={doneCount} aria-label="התקדמות באימון">
            {flat.map((k, i) => <span key={k} className={vals[k].done ? "t-seg is-done" : "t-seg"} style={{ ["--i" as string]: i }} />)}
          </div>
        </div>
      </header>

      <main id="main" className="t-wo__main">
        {blocks.map((b, bi) => b.superset ? (
          <div key={bi} className="t-link-block" role="group" aria-label="סופרסט, תרגילים מקושרים">
            <p className="t-link-block__tag"><Icon name="link" size={16} /> סופרסט · עוברים בין התרגילים בלי מנוחה</p>
            {b.ei.map(exercise)}
          </div>
        ) : exercise(b.ei[0]))}

        <section className="t-finish" aria-labelledby="fh">
          <h2 id="fh" className="t-h2">סיום</h2>
          {finished ? (
            <p className="t-finish__ok" role="status"><Icon name="check" /> {finished === "full" ? "האימון נשמר. כל הכבוד על ההגעה." : "נשמר מה שבוצע. גם אימון חלקי נחשב."} <span className="t-muted">(הדגמה)</span></p>
          ) : (
            <>
              <p className="t-muted">{doneCount === flat.length ? "סיימת את כל הסטים." : `נותרו ${flat.length - doneCount} סטים. אפשר לסיים עכשיו, גם חלקית.`}</p>
              <div className="t-finish__btns">
                <button type="button" className="t-btn t-btn--lime t-btn--xl" onClick={() => setFinished("full")}><Icon name="flag" /> סיום אימון</button>
                <button type="button" className="t-btn t-btn--outline t-btn--xl" onClick={() => setFinished("partial")}>סיום חלקי ושמירה</button>
              </div>
            </>
          )}
        </section>
      </main>

      <aside className="t-rest" aria-label="טיימר מנוחה">
        <div className="t-rest__bar" aria-hidden="true"><span style={{ inlineSize: `${pct}%` }} /></div>
        <div className="t-rest__in">
          <div className="t-rest__time">
            <Icon name="timer" size={22} />
            <output className="ltr t-rest__n" aria-live="off">{fmt(shown)}</output>
            <span className="t-rest__lbl">{running ? "מנוחה בעיצומה" : over ? "המנוחה הסתיימה" : planned ? "מנוחה מומלצת" : "אין מנוחה לסט הזה"}</span>
          </div>
          <div className="t-rest__btns">
            <button type="button" className="t-btn t-btn--lime" onClick={start} disabled={running || !planned}><Icon name="play" size={18} filled /> התחלת מנוחה</button>
            <button type="button" className="t-btn t-btn--onink" onClick={reset} disabled={!running && !over}><Icon name="reset" size={18} /> איפוס</button>
          </div>
        </div>
        <p className="sr-only" role="status">{over ? "המנוחה הסתיימה" : ""}</p>
      </aside>
    </div>
  );
}
