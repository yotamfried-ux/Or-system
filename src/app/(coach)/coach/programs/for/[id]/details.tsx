"use client";
import { useState } from "react";
import { flushSync } from "react-dom";
import { isUniform } from "@/lib/programs/line";
import { measureOf, typedRange, wrongField, type ExerciseRx, type Measure, type SetRx } from "@/lib/programs/model";
import { measured } from "@/lib/programs/edit";

const measures: [Measure, string][] = [["reps", "חזרות"], ["range", "טווח חזרות"], ["seconds", "שניות"]];

/** What is not in the row itself: seconds or a range, effort, a drop set, and sets that differ from each other. */
export function Details({ e, person, drop, change, setDrop, done }: {
  e: ExerciseRx; person: string; drop: boolean | null; change: (fn: (sets: SetRx[]) => SetRx[]) => void; setDrop: (on: boolean) => void; done: () => void;
}) {
  const uniform = isUniform(e.sets), [apart, setApart] = useState(!uniform), by = measureOf(e.sets[0]), each = apart || !uniform;
  const put = (key: keyof SetRx, value: string, only?: number) => change((sets) => sets.map((s, i) => only === undefined || only === i ? { ...s, [key]: value } : s));
  const box = (key: keyof SetRx, label: string, i?: number, mode: "numeric" | "decimal" = "numeric") => { const s = e.sets[i ?? 0];
    return <input className="input" inputMode={mode} maxLength={12} value={String(s[key] ?? "")} aria-label={i === undefined ? undefined : `${label}, סט ${i + 1}`} id={i === undefined ? `d-${key}` : undefined} data-f={key}
      aria-invalid={wrongField(s)?.[0] === key || undefined} onChange={(ev) => {
        const found = key === "reps" || key === "reps_max" ? typedRange(ev.target.value) : null, range = key === "reps_max" && !found?.reps_max ? null : found, row = ev.target.closest(".pp-set");
        if (!range) return put(key, ev.target.value, i);
        // Written as a range: all the sets are measured in one, and this one has these two ends.
        flushSync(() => change((sets) => sets.map((x, k) => { const by = measured(x, "range"); return i !== undefined && k !== i ? by : { ...by, reps: range.reps, reps_max: range.reps_max ?? range.reps }; })));
        if (!range.reps_max) row?.querySelector<HTMLInputElement>("[data-f=reps_max]")?.focus();
      }} />; };
  const amount = (i: number) => by === "range" ? <span className="pp-set__range" dir="ltr">{box("reps", "חזרות, מ־", i)}<i aria-hidden="true">–</i>{box("reps_max", "חזרות, עד", i)}</span> : by === "seconds" ? box("seconds", "שניות", i) : box("reps", "חזרות", i);
  const problem = e.sets.map(wrongField).find(Boolean)?.[1];
  return <div className="stack pp-more">
    <fieldset className="field"><legend>במה מודדים?</legend><div className="choices">{measures.map(([key, label]) => <label className="choice" key={key}>
      <input type="radio" name="measure" checked={by === key} onChange={() => change((sets) => sets.map((s) => measured(s, key)))} /><span>{label}</span></label>)}</div></fieldset>
    <label className="pp-check"><input type="checkbox" checked={each} onChange={(ev) => { setApart(ev.target.checked); if (!ev.target.checked) change((sets) => sets.map(() => ({ ...sets[0] }))); }} />
      <span><b>סטים שונים</b><span className="meta">{each && !uniform ? "הורדת הסימון עושה את כל הסטים כמו הראשון" : "מספרים אחרים בכל סט"}</span></span></label>
    {drop !== null && <label className="pp-check"><input type="checkbox" checked={drop} onChange={(ev) => setDrop(ev.target.checked)} /><span><b>דרופ-סט</b><span className="meta">מורידים משקל בין הסטים</span></span></label>}
    {each ? <div className="pp-sets"><div className="pp-set pp-set--h" aria-hidden="true"><span /><span>{by === "seconds" ? "שניות" : "חזרות"}</span><span>מנוחה, שנ׳</span><span>RPE</span><span>RIR</span></div>
      {e.sets.map((s, i) => <div className="pp-set" key={i} role="group" aria-label={`סט ${i + 1}`}><b className="num">{i + 1}</b>{amount(i)}{box("rest_seconds", "מנוחה בשניות", i)}{box("rpe", "RPE", i, "decimal")}{box("rir", "RIR", i)}
        <input className="input pp-set__note" value={s.notes ?? ""} maxLength={2000} placeholder="הערה לסט" aria-label={`הערה, סט ${i + 1}`} onChange={(ev) => put("notes", ev.target.value, i)} /></div>)}</div>
      : <>
        <div className="pp-two"><div className="field"><label htmlFor="d-rir">כמה חזרות להשאיר ברזרבה? (לא חובה)</label>{box("rir", "RIR")}</div>
          <div className="field"><label htmlFor="d-rpe">מאמץ מ־1 עד 10, RPE (לא חובה)</label>{box("rpe", "RPE", undefined, "decimal")}</div></div>
        <div className="field"><label htmlFor="d-note">הערה ל<bdi>{person}</bdi> (לא חובה)</label><textarea id="d-note" className="textarea" maxLength={2000} value={e.sets[0].notes ?? ""} onChange={(ev) => put("notes", ev.target.value)} /></div></>}
    {problem && <p className="pp-error" role="status">{problem}</p>}
    <button type="button" className="btn btn--primary" onClick={done}>סיום</button>
  </div>;
}
