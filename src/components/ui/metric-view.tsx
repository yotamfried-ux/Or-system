"use client";
import { useState } from "react";
import { changeText, dateText, METRICS, withUnit, type Known, type MetricKey } from "@/lib/measurements";
import { averaged } from "@/lib/progress";
import { LineChart } from "./line-chart";

export type Series = Partial<Record<MetricKey, Known[]>>;

/** One metric at a time: what it is now and how it changed, in a sentence, and the chart under it.
 *  `calm`: for the trainee. The weight goes up and down from day to day, so after three weighings its line is an average. */
export function MetricView({ series, title, calm = false }: { series: Series; title: string; calm?: boolean }) {
  const shown = METRICS.filter((m) => series[m.key]?.length);
  const [picked, pick] = useState<MetricKey | null>(null);
  const metric = shown.find((m) => m.key === picked) ?? shown[0];
  if (!metric) return null;
  const points = series[metric.key]!, last = points[points.length - 1], before = points[points.length - 2], first = points[0];
  const average = calm && metric.key === "weight" && points.length > 2;
  return (
    <div className="stack">
      {shown.length > 1 && <fieldset className="field"><legend>איזה מדד להציג</legend><div className="choices">
        {shown.map((m) => <label key={m.key} className="choice"><input type="radio" name="metric" value={m.key} checked={m === metric} onChange={() => pick(m.key)} /><span>{m.label}</span></label>)}
      </div></fieldset>}
      <div className="stack-sm" aria-live="polite">
        <p className="mv-now"><b>{metric.label} {withUnit(metric.key, last.value)}</b>{average ? <> ב־{dateText(last.date)}.</> : before
          ? <>, {changeText(metric.key, last.value, before.value)} מהמדידה הקודמת ב־{dateText(before.date)}.</>
          : <> ב־{dateText(last.date)}. אחרי המדידה הבאה יופיע כאן השינוי.</>}</p>
        {points.length > 2 && <p className="meta">מאז {dateText(first.date)}: {changeText(metric.key, last.value, first.value)}.{average && " המשקל עולה ויורד מיום ליום, ולכן הקו מראה ממוצע."}</p>}
      </div>
      {before && <LineChart points={points} title={`${title}, ${metric.label}`} format={(v) => withUnit(metric.key, v)} day={dateText} trend={average ? { points: averaged(points), legend: "הקו: ממוצע של ארבע השקילות האחרונות. העיגולים: כל שקילה." } : undefined} />}
    </div>
  );
}
