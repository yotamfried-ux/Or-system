"use client";
import { useEffect, useState } from "react";
import { ExerciseDemo } from "@/components/exercise-demo";
import { Icon } from "@/components/ui/icons";
import { attempt } from "@/lib/attempt";
import type { ExerciseInfo } from "@/server/programs";
import { showExercise } from "../../actions";

/** How an exercise is done: the demonstration first, then the words. */
export function Show({ id, name }: { id: string; name: string }) {
  const [got, setGot] = useState<ExerciseInfo | null>(null), [problem, setProblem] = useState(""), [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    void attempt(() => showExercise(id)).then((r) => { if (!live) return; if (r.ok) setGot(r.data); else setProblem(r.message); });
    return () => { live = false; };
  }, [id, turn]);
  if (problem) return <div className="pp-show" role="alert"><p>{problem}</p><button type="button" className="btn btn--quiet" onClick={() => { setProblem(""); setTurn((n) => n + 1); }}>ניסיון נוסף</button></div>;
  if (!got) return <div className="pp-show" aria-busy="true"><p className="meta" role="status">טוענים את התרגיל…</p></div>;
  const list = (title: string, all: string[]) => all.length > 0 && <section><h3>{title}</h3><ul>{all.map((x) => <li key={x}>{x}</li>)}</ul></section>;
  const tags = [got.muscles || got.area, got.gear].filter(Boolean);
  return <div className="pp-show">
    {got.demo && <ExerciseDemo slug={got.demo} name={name} />}
    {got.video && <a className="btn btn--quiet" href={got.video} target="_blank" rel="noopener noreferrer"><Icon name="video" />צפייה בסרטון</a>}
    {got.nameEn && <p className="meta" dir="ltr" lang="en">{got.nameEn}</p>}
    {tags.length > 0 && <p className="pp-show__tags">{tags.map((x) => <span className="chip" key={x}>{x}</span>)}</p>}
    {got.how && <section><h3>איך מבצעים</h3><p>{got.how}</p></section>}
    {list("דגשים", got.points)}{list("טעויות נפוצות", got.mistakes)}
    {!got.how && !got.points.length && !got.demo && !got.video && <p className="muted">עוד אין הנחיות והדגמה. מוסיפים אותן במאגר התרגילים.</p>}
  </div>;
}
