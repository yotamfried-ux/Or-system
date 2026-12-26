import type { CSSProperties, ReactNode } from "react";
import { sunHeight, type WeekProgress } from "@/lib/week-progress";

type Counted = Pick<WeekProgress, "planned" | "done" | "partial">;

/**
 * The sun of the week: one part of the arc for each planned workout, and a sun that rises with those that were completed.
 * The drawing is decoration, so `children` always says the same in words (weekText).
 * `from`: how high it stood before. Given only right after a workout was saved, and then it rises once from there. With reduced motion it simply stands in its place.
 */
export function WeekSun({ progress, from, row = false, children }: { progress: Counted; from?: Counted; /** Beside its words, for a narrow place. */ row?: boolean; children: ReactNode }) {
  const { planned, done, partial } = progress, parts = Math.max(1, planned);
  const R = 132, seg = Math.PI / parts, gap = parts > 1 ? Math.min(.055, seg * .14) : 0;
  const at = (a: number) => `${(160 + R * Math.cos(a)).toFixed(1)} ${(172 - R * Math.sin(a)).toFixed(1)}`;
  return (
    <figure className={`wsun ${row ? "wsun--row" : ""} ${from ? "wsun--rises" : ""}`} style={{ "--sun": sunHeight(progress), "--sun-from": from && sunHeight(from) } as CSSProperties}>
      <svg viewBox="0 0 320 182" aria-hidden="true" focusable="false">
        {Array.from({ length: parts }, (_, i) => <path key={i} className={`wsun__part ${i < done ? "is-done" : i < done + partial ? "is-partial" : ""}`} d={`M${at(i * seg + gap)}A${R} ${R} 0 0 0 ${at((i + 1) * seg - gap)}`} />)}
        {/* The inner drawing ends at the horizon, so the sun comes up from behind it. */}
        <svg width="320" height="171" overflow="hidden"><circle className="wsun__disc" cx="160" cy="224" r="50" /></svg>
        <path d="M0 172h320" stroke="var(--ink)" strokeWidth="2.5" />
      </svg>
      <figcaption>{children}</figcaption>
    </figure>
  );
}

/** One week of many, about 40 px wide. The words stand beside it. */
export function MiniSun({ progress }: { progress: Counted }) {
  return (
    <svg className="wsun-mini" viewBox="0 0 40 32" aria-hidden="true" focusable="false">
      <path d="M5 30a15 15 0 0 1 30 0" fill="none" stroke="var(--sky-2)" strokeWidth="2.5" />
      <svg width="40" height="30" overflow="hidden"><circle cx="20" cy={progress.planned ? 46 - sunHeight(progress) * 30 : 60} r="10" fill="var(--hi)" stroke="var(--ink)" strokeWidth="1.5" /></svg>
      <path d="M0 30.5h40" stroke="var(--ink)" strokeWidth="2" />
    </svg>
  );
}
