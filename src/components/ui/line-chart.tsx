/** Small server-rendered SVG line chart (progress over time). Palette: blues only, series told apart by dash + direct end label.
 *  The data table on the same page is the accessible equivalent; the SVG carries a role="img" summary. */
type Point = { date: string; value: number };
export type Series = { key: string; label: string; points: Point[] };

const strokes = ["var(--ink)", "var(--mid-2)", "var(--link)", "var(--navy-2)", "var(--sky-2)", "var(--mid-2)"];
const dashes = ["", "6 4", "2 4", "10 4 2 4", "1 3", "14 3"];

export function LineChart({ series, unit, title, height = 230 }: { series: Series[]; unit: string; title: string; height?: number }) {
  const live = series.filter((s) => s.points.length > 0);
  const all = live.flatMap((s) => s.points);
  if (all.length === 0) return null;
  const W = 420, H = height, padL = 12, padR = 52, padT = 14, padB = 30;
  const t = (d: string) => new Date(d + "T12:00:00Z").getTime();
  const xs = all.map((p) => t(p.date)); const ys = all.map((p) => p.value);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const span = Math.max(y1 - y0, 1); y0 -= span * 0.15; y1 += span * 0.15;
  // RTL reading: newest on the left, oldest on the right.
  const X = (d: string) => x1 === x0 ? (padL + W - padR) / 2 : padL + (1 - (t(d) - x0) / (x1 - x0)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - (v - y0) / (y1 - y0)) * (H - padT - padB);
  const fmt = (d: string) => d.slice(8, 10) + "." + d.slice(5, 7);
  const ticks = [y0 + (y1 - y0) * 0.2, y0 + (y1 - y0) * 0.5, y0 + (y1 - y0) * 0.8];
  const summary = live.map((s) => { const p = [...s.points].sort((a, b) => a.date.localeCompare(b.date)); const a = p[0], b = p[p.length - 1];
    return `${s.label}: ${a.value} ${unit} ב־${fmt(a.date)}${p.length > 1 ? `, ${b.value} ${unit} ב־${fmt(b.date)}` : ""}`; }).join("; ");
  const firstDate = new Date(x0).toISOString().slice(0, 10), lastDate = new Date(x1).toISOString().slice(0, 10);
  return (
    <figure className="lchart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${summary}`}>
        {ticks.map((v, i) => <g key={i}><line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} className="lchart__grid" /><text x={W - padR + 6} y={Y(v) + 4} className="lchart__tick">{v.toFixed(y1 - y0 < 12 ? 1 : 0)}</text></g>)}
        <text x={X(lastDate)} y={H - 8} className="lchart__tick" textAnchor="start">{fmt(lastDate)}</text>
        {x1 !== x0 && <text x={X(firstDate)} y={H - 8} className="lchart__tick" textAnchor="end">{fmt(firstDate)}</text>}
        {live.map((s, i) => { const p = [...s.points].sort((a, b) => a.date.localeCompare(b.date));
          const d = p.map((pt, j) => `${j ? "L" : "M"}${X(pt.date).toFixed(1)},${Y(pt.value).toFixed(1)}`).join(" ");
          const last = p[p.length - 1];
          return <g key={s.key}>
            <path d={d} fill="none" stroke={strokes[i % strokes.length]} strokeWidth={2.25} strokeDasharray={dashes[i % dashes.length]} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            {p.map((pt) => <circle key={pt.date} cx={X(pt.date)} cy={Y(pt.value)} r={3.5} fill="var(--surface)" stroke={strokes[i % strokes.length]} strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
            {live.length > 1 && <text x={X(last.date) - 8} y={Y(last.value) + 4} className="lchart__label" textAnchor="end">{s.label}</text>}
          </g>; })}
      </svg>
      {live.length > 1 && <figcaption className="lchart__legend">{live.map((s, i) => <span key={s.key}><svg width="22" height="8" aria-hidden="true"><line x1="1" x2="21" y1="4" y2="4" stroke={strokes[i % strokes.length]} strokeWidth="2.25" strokeDasharray={dashes[i % dashes.length]} /></svg>{s.label}</span>)}</figcaption>}
    </figure>
  );
}
