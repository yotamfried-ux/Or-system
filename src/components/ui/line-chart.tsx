/** Small SVG line chart of one metric over time. The dates and values at both ends are written out, and a line under the
 *  chart says which way time runs. The data table on the same page is the accessible equivalent. */
export type Point = { date: string; value: number };
type Props = { points: Point[]; title: string; format: (v: number) => string; day: (iso: string) => string; height?: number;
  /** A calmer line instead of the one through every value, and what it is. The values stay as circles. */
  trend?: { points: Point[]; legend: string };
  /** What the last point is, under the chart. */
  last?: string };

const t = (d: string) => new Date(d + "T12:00:00Z").getTime();

export function LineChart({ points, title, format, day, height = 230, trend, last: end = "המדידה האחרונה" }: Props) {
  const p = [...points].sort((a, b) => a.date.localeCompare(b.date));
  if (!p.length) return null;
  const first = p[0], last = p[p.length - 1], one = first === last;
  const W = 420, H = height, padL = 14, padR = 50, padT = 28, padB = 32;
  const x0 = t(first.date), x1 = t(last.date);
  let y0 = Math.min(...p.map((q) => q.value)), y1 = Math.max(...p.map((q) => q.value));
  const span = Math.max(y1 - y0, 1); y0 -= span * 0.15; y1 += span * 0.15;
  // RTL reading: oldest on the right, newest on the left.
  const X = (d: string) => one ? (padL + W - padR) / 2 : padL + (1 - (t(d) - x0) / (x1 - x0)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - (v - y0) / (y1 - y0)) * (H - padT - padB);
  const ticks = [0.2, 0.5, 0.8].map((k) => y0 + (y1 - y0) * k);
  const drawn = trend ? [...trend.points].sort((a, b) => a.date.localeCompare(b.date)) : p;
  const path = drawn.map((q, i) => `${i ? "L" : "M"}${X(q.date).toFixed(1)},${Y(q.value).toFixed(1)}`).join(" ");
  // The number at an end is written on the side that the line does not come from.
  const beside = (end: Point, next: Point | undefined) => Y(end.value) + (next && next.value > end.value ? 22 : -13);
  const mid = (padL + W - padR) / 2;
  return (
    <figure className="lchart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${format(first.value)} ב־${day(first.date)}${one ? "" : `, ${format(last.value)} ב־${day(last.date)}`}`}>
        {ticks.map((v, i) => <g key={i}><line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} className="lchart__grid" /><text x={W - padR + 8} y={Y(v) + 4} className="lchart__tick">{v.toFixed(y1 - y0 < 12 ? 1 : 0)}</text></g>)}
        <path d={path} fill="none" stroke="var(--ink)" strokeWidth={trend ? 3 : 2.25} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {p.map((q) => <g key={q.date}><circle cx={X(q.date)} cy={Y(q.value)} r={p.length > 60 ? 2 : trend ? 3.5 : 4} fill={q === last && !trend ? "var(--ink)" : "var(--surface)"} stroke={trend ? "var(--mid-2)" : "var(--ink)"} strokeWidth={2} vectorEffect="non-scaling-stroke" />
          <circle cx={X(q.date)} cy={Y(q.value)} r={13} fill="transparent"><title>{`${day(q.date)}: ${format(q.value)}`}</title></circle></g>)}
        <text x={X(last.date)} y={beside(last, drawn.at(-2))} className="lchart__label" textAnchor={one ? "middle" : "start"}>{Math.round(last.value * 100) / 100}</text>
        {!one && <text x={X(first.date)} y={beside(first, drawn[1])} className="lchart__label" textAnchor="end">{Math.round(first.value * 100) / 100}</text>}
        <text x={X(last.date)} y={H - 6} className="lchart__tick" textAnchor={one ? "middle" : "start"}>{day(last.date)}</text>
        {!one && <text x={X(first.date)} y={H - 6} className="lchart__tick" textAnchor="end">{day(first.date)}</text>}
        {!one && <path d={`M${mid + 34},${H - 11}H${mid - 34}m7,-5l-7,5l7,5`} className="lchart__time" />}
      </svg>
      {!one && <figcaption className="lchart__legend">{trend && <span>{trend.legend}</span>}<span>הזמן מתקדם מימין לשמאל.{!trend && ` ${end} משמאל.`}</span></figcaption>}
    </figure>
  );
}
