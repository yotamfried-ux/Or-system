"use client";
import { useEffect, useState } from "react";
import { MediaItem, privateFile } from "./media";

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

/** One of the two photos. Its address is asked for only once it is shown, and again when another photo takes its place. */
function Side({ photo, label, month, show }: { photo?: GalleryPhoto; label: string; month: string; show: boolean }) {
  const [loaded, setLoaded] = useState<{ id: string; url: string | null } | null>(null);
  const id = show ? photo?.id : undefined;
  useEffect(() => {
    if (!id) return;
    let current = true;
    void privateFile(id).then((url) => { if (current) setLoaded({ id, url }); });
    return () => { current = false; };
  }, [id]);
  if (!photo) return <p className="cmp__photo">חסרה תמונת {label} לחודש זה</p>;
  if (!show) return <p className="cmp__photo">{label}, {formatMonth(month)}</p>;
  const url = loaded?.id === photo.id ? loaded.url : undefined;
  return <div className="cmp__photo">
    {url ? <img src={url} alt={`תמונת ${label} של ${formatMonth(month)}`} referrerPolicy="no-referrer" onError={() => setLoaded({ id: photo.id, url: null })} />
      : url === null ? <p role="alert">התמונה אינה זמינה כרגע.</p> : <p role="status">טוען…</p>}
  </div>;
}

export function GalleryCompare({
  against,
  photos,
  videos,
  owner,
  above,
}: {
  against?: string;
  photos: GalleryPhoto[];
  videos: GalleryVideo[];
  owner: boolean;
  /** The month whose three slots are already shown above the list. */
  above?: string;
}) {
  const months = [...new Set(photos.map((p) => p.month))].sort().reverse();
  const listed = months.filter((m) => m.slice(0, 7) !== above);
  const requested = months.find(m => m.slice(0, 7) === against);
  // Earlier first: read from the right, the pair says "then" and "now".
  const [monthA, setMonthA] = useState((requested ? months.find(m => m !== requested) : months[1]) ?? months[0] ?? "");
  const [monthB, setMonthB] = useState(requested ?? months[0] ?? "");
  const [show, setShow] = useState(false);
  const photo = (m: string, a: string) => photos.find((p) => p.month === m && p.angle === a);
  const [angle, setAngle] = useState<GalleryPhoto["angle"]>(ANGLES.find(([a]) => photo(monthA, a) && photo(monthB, a))?.[0] ?? "front");
  const label = ANGLES.find(([a]) => a === angle)![1];

  return (
    <div className="stack" style={{ gap: 16 }}>
      {months.length === 0 && <p className="meta">אין עדיין תמונות התקדמות חודשיות להצגה.</p>}
      {months.length >= 2 && (
        <section className="stack" style={{ gap: 12 }} aria-label="השוואה בין חודשים">
          <h3>השוואה זו ליד זו</h3>
          <fieldset className="field"><legend className="sr-only">זווית להשוואה</legend><div className="choices">
            {ANGLES.map(([a, l]) => <label key={a} className="choice"><input type="radio" name="cmp-angle" checked={a === angle} onChange={() => setAngle(a)} /><span>{l}</span></label>)}
          </div></fieldset>
          <div className="cmp">
            {([["cmp-a", "חודש א׳", monthA, setMonthA], ["cmp-b", "חודש ב׳", monthB, setMonthB]] as const).map(([id, name, month, set]) => (
              <div key={id} className="field">
                <label htmlFor={id}>{name}</label>
                <select id={id} className="select" value={month} onChange={(e) => set(e.target.value)}>
                  {months.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
                </select>
                <Side photo={photo(month, angle)} label={label} month={month} show={show} />
              </div>
            ))}
          </div>
          <button type="button" className={show ? "btn btn--quiet" : "btn btn--strong"} style={{ justifySelf: "start" }} onClick={() => setShow(!show)}>{show ? "הסתרת התמונות" : "הצגת שתי התמונות"}</button>
        </section>
      )}
      {listed.length > 0 && <section className="stack" style={{ gap: 12 }} aria-label="תמונות לפי חודש">
        <h3>תמונות לפי חודש</h3>
        {listed.map((m) => {
          const missing = ANGLES.filter(([a]) => !photo(m, a)).map(([, l]) => l);
          const complete = missing.length === 0;
          return (
            <section key={m} id={"photos-"+m.slice(0,7)} className="panel stack" style={{ gap: 10 }} aria-label={`סט חודשי ${formatMonth(m)}`}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <strong>חודש {formatMonth(m)}</strong>
                <span className={complete ? "chip chip--ok" : "chip chip--info"}>
                  {complete ? "סט מלא (3/3 זוויות)" : `סט חלקי (${3 - missing.length}/3) · חסר: ${missing.join(", ")}`}
                </span>
              </div>
              <div className="form-grid" style={{ alignItems: "start" }}>
                {ANGLES.map(([a]) => {
                  const item = photo(m, a);
                  return item && <MediaItem key={item.id} id={item.id} angle={a} month={formatMonth(m)} date={owner ? item.shared ? "אור רואה" : "רק אני רואה" : item.date} owner={owner} shared={item.shared} />;
                })}
              </div>
            </section>
          );
        })}
      </section>}

      {videos.length > 0 && (
        <section className="stack" style={{ gap: 8 }} aria-label="סרטוני טכניקה">
          <h3>סרטוני טכניקה בעמוד זה ({videos.length})</h3>
          {videos.map((v) => <MediaItem key={v.id} id={v.id} angle={null} date={v.date + (owner ? v.shared ? " · אור רואה" : " · רק אני רואה" : "")} owner={owner} shared={v.shared} />)}
        </section>
      )}
    </div>
  );
}
