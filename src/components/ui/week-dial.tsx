import { dayShort } from "@/lib/dates";

export type DialDay = { date: string; key: string };

/**
 * Weekly ring (Or's pick from design A, drawn smaller): one segment per day, Sunday at the top, running in the RTL
 * reading direction. Done = deep blue, partial = half-tone blue, today = light-blue accent, planned = pale blue,
 * missed = dashed neutral. Day names are drawn only at large sizes; the day row beside it always names them in text.
 */
export function WeekDial({ days, done, planned, partial, size = 168 }: { days: DialDay[]; done: number; planned: number; partial: number; size?: number }) {
  const R = 138, C = 160, seg = 360 / 7, gap = 4, labels = size >= 260;
  const arc = (i: number) => {
    const a0 = (-90 - i * seg - gap / 2) * Math.PI / 180, a1 = (-90 - (i + 1) * seg + gap / 2) * Math.PI / 180;
    return `M ${C + R * Math.cos(a0)} ${C + R * Math.sin(a0)} A ${R} ${R} 0 0 0 ${C + R * Math.cos(a1)} ${C + R * Math.sin(a1)}`;
  };
  return (
    <figure className="wdial" style={{ width: size }}>
      <svg viewBox="0 0 320 320" aria-hidden="true" focusable="false">
        {days.map((x, i) => <path key={x.date} d={arc(i)} className={`wdial__seg is-${x.key}`} />)}
        {labels && days.map((x, i) => { const a = (-90 - (i + 0.5) * seg) * Math.PI / 180; return <text key={x.date + "t"} x={C + R * Math.cos(a)} y={C + R * Math.sin(a) + 4} className="wdial__day">{dayShort(x.date)}</text>; })}
      </svg>
      <figcaption className="wdial__center"><b className="num"><bdi>{done}/{planned}</bdi></b><span>אימונים השבוע{partial ? ` · ${partial} חלקי` : ""}</span></figcaption>
    </figure>
  );
}
