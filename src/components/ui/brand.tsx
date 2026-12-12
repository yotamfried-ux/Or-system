export function Wordmark({ size = 30, tone = "ink" }: { size?: number; tone?: "ink" | "light" }) {
  return <span className="wordmark" style={{display:"inline-flex", alignItems:"center", gap:8, color:tone === "light" ? "#fff" : "var(--ink)"}}>
    <img src="/or/logo-192.webp" width={size*2.1} height={size*1.45} style={{objectFit:"cover",objectPosition:"50% 32%",borderRadius:10}} alt="Or Zandbank" />
    <span style={{fontSize:size*.8,fontWeight:900}}>אור</span>
  </span>;
}

/** Progress ring filling in reading direction. value/max are integers. */
export function Ring({ value, max, size = 96, stroke = 9, label, sub, tone = "ink" }: { value: number; max: number; size?: number; stroke?: number; label: React.ReactNode; sub?: string; tone?: "ink" | "sun" | "lilac" }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const color = tone === "sun" ? "var(--hi)" : tone === "lilac" ? "var(--mid-2)" : "var(--ink)";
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
