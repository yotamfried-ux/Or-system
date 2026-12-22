"use client";
import { useState } from "react";
import { MediaItem } from "./media";

export interface GalleryPhoto {
  id: string;
  month: string;
  angle: "front" | "side" | "back";
  date: string;
  shared: boolean;
}

export interface GalleryVideo {
  id: string;
  date: string;
  shared: boolean;
}

const ANGLES: ["front" | "side" | "back", string][] = [
  ["front", "חזית"],
  ["side", "פרופיל"],
  ["back", "גב"],
];

function formatMonth(m: string) {
  const [y, mm] = m.split("-");
  return y && mm ? `${mm}.${y}` : m;
}

export function GalleryCompare({
  against,
  photos,
  videos,
  owner,
}: {
  against?: string;
  photos: GalleryPhoto[];
  videos: GalleryVideo[];
  owner: boolean;
}) {
  const months = [...new Set(photos.map((p) => p.month))].sort().reverse();
  const requested = months.find(m => m.slice(0, 7) === against);
  const [monthA, setMonthA] = useState(months.find(m => m !== requested) ?? months[0] ?? "");
  const [monthB, setMonthB] = useState(requested ?? months[1] ?? months[0] ?? "");
  const [compareOpen, setCompareOpen] = useState(months.length >= 2);

  const byMonth = (m: string) => {
    const map = new Map<"front" | "side" | "back", GalleryPhoto>();
    for (const p of photos) {
      if (p.month === m && !map.has(p.angle)) map.set(p.angle, p);
    }
    return map;
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      {months.length === 0 ? (
        <p className="meta">אין עדיין תמונות התקדמות חודשיות להצגה.</p>
      ) : (
        <>
          {months.length >= 2 && (
            <div className="panel stack" style={{ gap: 12 }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <strong>השוואה חודשית לפי זווית תואמת</strong>
                <button type="button" className="btn btn--sm btn--ghost" onClick={() => setCompareOpen((v) => !v)}>
                  {compareOpen ? "הסתרת השוואה" : "הצגת השוואה"}
                </button>
              </div>
              {compareOpen && (
                <>
                  <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
                    <div className="field">
                      <label htmlFor="cmp-a">חודש א׳</label>
                      <select id="cmp-a" className="input" value={monthA} onChange={(e) => setMonthA(e.target.value)}>
                        {months.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="cmp-b">חודש ב׳</label>
                      <select id="cmp-b" className="input" value={monthB} onChange={(e) => setMonthB(e.target.value)}>
                        {months.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="stack" style={{ gap: 12 }}>
                    {ANGLES.map(([ang, label]) => {
                      const pA = byMonth(monthA).get(ang);
                      const pB = byMonth(monthB).get(ang);
                      return (
                        <div key={ang} className="stack" style={{ gap: 6 }}>
                          <strong className="meta">זווית: {label}</strong>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%,220px), 1fr))", gap: 12 }}>
                            <div>
                              <small className="meta">{formatMonth(monthA)}</small>
                              {pA ? <MediaItem id={pA.id} angle={pA.angle} date={pA.date} owner={owner} /> : <p className="meta">חסרה תמונת {label} לחודש זה</p>}
                            </div>
                            <div>
                              <small className="meta">{formatMonth(monthB)}</small>
                              {pB ? <MediaItem id={pB.id} angle={pB.angle} date={pB.date} owner={owner} /> : <p className="meta">חסרה תמונת {label} לחודש זה</p>}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="stack" style={{ gap: 12 }}>
            {months.map((m) => {
              const set = byMonth(m);
              const missing = ANGLES.filter(([a]) => !set.has(a)).map(([, l]) => l);
              const complete = missing.length === 0;
              return (
                <section key={m} id={"photos-"+m.slice(0,7)} className="panel stack" style={{ gap: 10 }} aria-label={`סט חודשי ${formatMonth(m)}`}>
                  <div className="row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <strong>חודש {formatMonth(m)}</strong>
                    <span className={complete ? "chip chip--ok" : "chip chip--info"}>
                      {complete ? "סט מלא (3/3 זוויות)" : `סט חלקי (${3 - missing.length}/3) · חסר: ${missing.join(", ")}`}
                    </span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%,200px), 1fr))", gap: 12 }}>
                    {ANGLES.map(([ang, label]) => {
                      const item = set.get(ang);
                      return (
                        <div key={ang}>
                          {item ? (
                            <>
                              <MediaItem id={item.id} angle={item.angle} date={item.date} owner={owner} />
                              {owner && <span className="meta">{item.shared ? "משותף עם אור" : "פרטי"}</span>}
                            </>
                          ) : (
                            <p className="meta">אין תמונת {label}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      {videos.length > 0 && (
        <section className="stack" style={{ gap: 8 }} aria-label="סרטוני טכניקה">
          <strong>סרטוני טכניקה בעמוד זה ({videos.length})</strong>
          {videos.map((v) => (
            <div key={v.id}>
              <MediaItem id={v.id} angle={null} date={v.date} owner={owner} />
              {owner && <span className="meta">{v.shared ? "משותף עם אור" : "פרטי"}</span>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
