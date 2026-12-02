/** Daybreak signature: a sun rising from the horizon (אור = light). */
export function Wordmark({ size = 30, tone = "ink" }: { size?: number; tone?: "ink" | "light" }) {
  const color = tone === "ink" ? "var(--ink)" : "#fffefb";
  return (
    <span className="wordmark" style={{ display: "inline-flex", alignItems: "center", gap: 8, color }}>
      <svg width={size * 1.15} height={size} viewBox="0 0 46 40" aria-hidden="true" focusable="false">
        <path d="M5 30a18 18 0 0 1 36 0" fill="var(--sun)" />
        <path d="M11 30a12 12 0 0 1 24 0" fill="none" stroke={color} strokeWidth="2" />
        <path d="M2 31.5h42" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: size * 0.95, lineHeight: 1 }}>אור</span>
    </span>
  );
}

/** Progress ring filling in reading direction. value/max are integers. */
export function Ring({ value, max, size = 96, stroke = 9, label, sub, tone = "ink" }: { value: number; max: number; size?: number; stroke?: number; label: React.ReactNode; sub?: string; tone?: "ink" | "sun" | "lilac" }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const color = tone === "sun" ? "var(--sun)" : tone === "lilac" ? "var(--lilac-2)" : "var(--ink)";
  return (
    <span className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false">
        <circle className="ring__track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle className="ring__value" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} stroke={color}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - ratio)} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ stroke: color }} />
      </svg>
      <span className="ring__label">{label}{sub && <small>{sub}</small>}</span>
    </span>
  );
}

/** Small rising-sun mark used on today's day marker. */
export function Sunrise({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 16a8 8 0 0 1 16 0" fill="currentColor" opacity=".9" />
      <path d="M2.5 17.5h19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
