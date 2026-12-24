"use client";
import { useState } from "react";
import { Icon } from "@/components/ui/icons";
import { setProblem, type ExerciseRx, type SetRx } from "@/lib/programs/model";
import { isUniform, prescriptionLine } from "@/lib/programs/line";

type Change = (fn: (e: ExerciseRx) => ExerciseRx) => void;
const MAX_SETS = 100;

/** One line per exercise. A press opens its sets: one row of values for all of them, or a row for each. */
export function ExerciseCard({ e, open, toggle, change, extra, tools }: { e: ExerciseRx; open: boolean; toggle: () => void; change: Change; extra: () => SetRx; tools: React.ReactNode }) {
  const [apart, setApart] = useState(false);
  const problem = e.sets.map(setProblem).find(Boolean);
  const shown = open || !!problem, uniform = isUniform(e.sets), together = uniform && !apart;
  const put = (k: keyof SetRx, value: string, only?: number) => change((x) => ({ ...x, sets: x.sets.map((y, j) => (only === undefined || j === only ? { ...y, [k]: value } : y)) }));
  const input = (k: keyof SetRx, label: React.ReactNode, value: SetRx, mode?: "numeric" | "decimal", only?: number) => (
    <label className="pb-cell" role={only === undefined ? undefined : "cell"}>{label}
      <input className="input num" inputMode={mode} value={(value[k] as string | number | undefined) ?? ""} aria-invalid={setProblem(value) && (k === "reps" || k === "rest_seconds") ? true : undefined} onChange={(ev) => put(k, ev.target.value, only)} />
    </label>);
  const count = (n: number) => change((x) => ({ ...x, sets: n < x.sets.length ? x.sets.slice(0, n) : [...x.sets, { ...(x.sets.at(-1) ?? extra()) }] }));
  return (
    <article className={`pb-ex ${shown ? "is-open" : ""}`}>
      <h3 className="pb-ex__h"><button type="button" aria-expanded={shown} onClick={toggle}><span className="pb-ex__name">{e.name}</span><span className="pb-ex__line">{prescriptionLine(e.sets)}</span></button></h3>
      {shown && <>
        {together ? <div className="pb-all">
          <div className="pb-count" role="group" aria-label={`מספר הסטים של ${e.name}`}>
            <button type="button" className="iconbtn" aria-label="סט אחד פחות" disabled={e.sets.length <= 1} onClick={() => count(e.sets.length - 1)}><Icon name="minus" /></button>
            <span aria-live="polite"><b className="num">{e.sets.length}</b> סטים</span>
            <button type="button" className="iconbtn" aria-label="עוד סט" disabled={e.sets.length >= MAX_SETS} onClick={() => count(e.sets.length + 1)}><Icon name="plus" /></button>
          </div>
          {input("reps", <span>חזרות</span>, e.sets[0], "numeric")}{input("rest_seconds", <span>מנוחה (שנ׳)</span>, e.sets[0], "numeric")}
          <details className="pb-more"><summary>RPE, RIR והערה</summary><div>
            {input("rpe", <span>RPE (רשות)</span>, e.sets[0], "decimal")}{input("rir", <span>RIR (רשות)</span>, e.sets[0], "numeric")}{input("notes", <span>הערה למתאמנת (רשות)</span>, e.sets[0])}
          </div></details>
        </div> : <div className="pb-sets" role="table" aria-label={`סטים של ${e.name}`}>
          <div className="pb-set pb-set--head" role="row"><span role="columnheader">סט</span><span role="columnheader">חזרות</span><span role="columnheader">מנוחה (שנ׳)</span><span role="columnheader">RPE</span><span role="columnheader">RIR</span><span role="columnheader">הערה</span><span role="columnheader"><span className="sr-only">הסרה</span></span></div>
          {e.sets.map((s, si) => { const name = (label: string) => <span className="sr-only">{label}<span className="pb-cell__set">, סט {si + 1}</span></span>;
            return <div key={si} className="pb-set" role="row">
              <span role="cell" className="num pb-set__n">{si + 1}</span>
              {input("reps", name("חזרות"), s, "numeric", si)}{input("rest_seconds", name("מנוחה בשניות"), s, "numeric", si)}{input("rpe", name("RPE (רשות)"), s, "decimal", si)}{input("rir", name("RIR (רשות)"), s, "numeric", si)}{input("notes", name("הערה למתאמנת (רשות)"), s, undefined, si)}
              <span role="cell"><button type="button" className="iconbtn" aria-label={`הסרת סט ${si + 1}`} disabled={e.sets.length <= 1} onClick={() => change((x) => ({ ...x, sets: x.sets.filter((_, j) => j !== si) }))}><Icon name="x" /></button></span>
            </div>; })}
        </div>}
        <div className="row pb-ex__tools">
          {!together && <button type="button" className="btn btn--sm btn--quiet" disabled={e.sets.length >= MAX_SETS} onClick={() => count(e.sets.length + 1)}><Icon name="plus" size={16} />סט</button>}
          {uniform && <button type="button" className="btn btn--sm btn--quiet" aria-pressed={apart} onClick={() => setApart(!apart)}>סטים שונים</button>}
          {tools}
        </div>
      </>}
    </article>
  );
}
