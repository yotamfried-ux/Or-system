"use client";
import { useState } from "react";
import { program } from "@/review/fixtures";
import { Icon, Shell } from "../shared";

type GType = "regular" | "superset" | "drop_set" | "giant";
type Ex = { id: string; name: string; sets: string; reps: string; rest: string; rpe: string; rir: string; notes: string };
type Grp = { id: string; type: GType; exercises: Ex[] };

const TYPE_LABEL: Record<GType, string> = { regular: "רגיל", superset: "סופרסט", drop_set: "דרופ סט", giant: "סט ענק" };
const TYPE_HINT: Record<GType, string> = {
  regular: "תרגיל בודד",
  superset: "שני תרגילים ברצף, מנוחה בסוף הזוג",
  drop_set: "הורדת משקל ללא מנוחה",
  giant: "שלושה תרגילים ומעלה ברצף",
};

let uid = 0;
const nid = () => `n${++uid}`;
const init: Grp[] = program.workouts[0].groups.map((g) => ({
  id: nid(), type: g.type,
  exercises: g.exercises.map((e) => ({ id: nid(), name: e.name, sets: String(e.sets), reps: e.reps, rest: String(e.rest), rpe: e.rpe, rir: "", notes: "" })),
}));

function move<T>(a: T[], i: number, d: number): T[] {
  const j = i + d;
  if (j < 0 || j >= a.length) return a;
  const c = a.slice(); [c[i], c[j]] = [c[j], c[i]]; return c;
}

export default function BuilderPage() {
  const [groups, setGroups] = useState<Grp[]>(init);
  const [version, setVersion] = useState(`גרסה ${program.version} · טיוטה`);
  const [msg, setMsg] = useState("");
  const wk = program.workouts[0];

  const patchEx = (gi: number, ei: number, p: Partial<Ex>) =>
    setGroups((gs) => gs.map((g, i) => i !== gi ? g : { ...g, exercises: g.exercises.map((e, j) => j === ei ? { ...e, ...p } : e) }));
  const add = (name: string) => {
    setGroups((gs) => [...gs, { id: nid(), type: "regular", exercises: [{ id: nid(), name, sets: "3", reps: "10", rest: "90", rpe: "", rir: "", notes: "" }] }]);
    setMsg(`נוסף: ${name}`);
  };
  const remove = (gi: number, ei: number) =>
    setGroups((gs) => gs.map((g, i) => i !== gi ? g : { ...g, exercises: g.exercises.filter((_, j) => j !== ei) }).filter((g) => g.exercises.length > 0));
  const setType = (gi: number, type: GType) => setGroups((gs) => gs.map((g, i) => i === gi ? { ...g, type } : g));
  const label = (g: Grp) => (g.type === "superset" && g.exercises.length >= 3 ? TYPE_LABEL.giant : TYPE_LABEL[g.type]);
  const linked = (g: Grp) => g.type !== "regular" && g.exercises.length > 1;

  return (
    <Shell active="builder">
      <header className="db-bhead">
        <div className="db-pagehead" style={{ marginBottom: 0 }}>
          <div className="db-pagehead-text">
            <p className="db-eyebrow">בונה תוכניות · {program.classification}</p>
            <h1 className="db-display">{program.name}</h1>
          </div>
          <div className="db-actions">
            <button type="button" className="db-btn is-primary" onClick={() => setMsg(`פורסם כ־${version}`)}><Icon name="check" size={18} /> פרסום לתוכנית</button>
          </div>
        </div>
        <div className="db-bmeta">
          <div className="db-field">
            <label className="db-label" htmlFor="ver">תווית גרסה</label>
            <input id="ver" className="db-input" value={version} onChange={(e) => setVersion(e.target.value)} />
          </div>
          <div className="db-field">
            <label className="db-label" htmlFor="wsel">אימון</label>
            <select id="wsel" className="db-select" defaultValue={wk.key}><option value={wk.key}>{wk.name}</option></select>
          </div>
          <p className="db-status" role="status" aria-live="polite">{msg}</p>
        </div>
      </header>

      <div className="db-twopane">
        <section aria-labelledby="w-h">
          <div className="db-sec-head">
            <h2 className="db-h2" id="w-h">{wk.name}</h2>
            <span className="db-count"><bdi>{groups.length}</bdi> קבוצות · שדות עם <span className="db-req" aria-hidden="true">*</span><span className="sr-only">כוכבית</span> הם חובה</span>
          </div>
          <ol className="db-groups">
            {groups.map((g, gi) => (
              <li key={g.id} className={`db-group is-${g.type}${g.type === "superset" && g.exercises.length >= 3 ? " is-giant" : ""}`}>
                <div className="db-group-head">
                  <span className="db-grow">
                    <span className="db-chip is-blue">{label(g)}</span>
                    <span className="db-muted db-small" style={{ fontWeight: 400 }}>{TYPE_HINT[g.type]}</span>
                  </span>
                  <label className="sr-only" htmlFor={`t-${g.id}`}>סוג קבוצה</label>
                  <select id={`t-${g.id}`} className="db-select" value={g.type} onChange={(e) => setType(gi, e.target.value as GType)}>
                    <option value="regular">רגיל</option><option value="superset">סופרסט / סט ענק</option><option value="drop_set">דרופ סט</option>
                  </select>
                  <span className="db-iconrow">
                    <button type="button" className="db-iconbtn" disabled={gi === 0} onClick={() => setGroups(move(groups, gi, -1))} aria-label={`הזזת הקבוצה למעלה, קבוצה ${gi + 1}`}><Icon name="up" /></button>
                    <button type="button" className="db-iconbtn" disabled={gi === groups.length - 1} onClick={() => setGroups(move(groups, gi, 1))} aria-label={`הזזת הקבוצה למטה, קבוצה ${gi + 1}`}><Icon name="down" /></button>
                  </span>
                </div>
                <ol className={linked(g) ? "db-linked" : undefined}>
                  {g.exercises.map((e, ei) => (
                    <li key={e.id} className="db-ex">
                      <div className="db-ex-top">
                        <span className="db-ex-name">{e.name}</span>
                        <span className="db-iconrow">
                          {g.exercises.length > 1 ? (<>
                            <button type="button" className="db-iconbtn" disabled={ei === 0} aria-label={`הזזת ${e.name} למעלה בקבוצה`} onClick={() => setGroups((gs) => gs.map((x, i) => i === gi ? { ...x, exercises: move(x.exercises, ei, -1) } : x))}><Icon name="up" /></button>
                            <button type="button" className="db-iconbtn" disabled={ei === g.exercises.length - 1} aria-label={`הזזת ${e.name} למטה בקבוצה`} onClick={() => setGroups((gs) => gs.map((x, i) => i === gi ? { ...x, exercises: move(x.exercises, ei, 1) } : x))}><Icon name="down" /></button>
                          </>) : null}
                          <button type="button" className="db-iconbtn" aria-label={`הסרת ${e.name}`} onClick={() => remove(gi, ei)}><Icon name="trash" /></button>
                        </span>
                      </div>
                      <div className="db-trio">
                        <div className="db-field"><label className="db-label" htmlFor={`s-${e.id}`}>סטים <span className="db-req" aria-hidden="true">*</span></label>
                          <input id={`s-${e.id}`} className="db-input" inputMode="numeric" required value={e.sets} onChange={(ev) => patchEx(gi, ei, { sets: ev.target.value })} /></div>
                        <div className="db-field"><label className="db-label" htmlFor={`r-${e.id}`}>חזרות <span className="db-req" aria-hidden="true">*</span></label>
                          <input id={`r-${e.id}`} className="db-input ltr" inputMode="text" required value={e.reps} onChange={(ev) => patchEx(gi, ei, { reps: ev.target.value })} style={{ display: "block" }} /></div>
                        <div className="db-field"><label className="db-label" htmlFor={`m-${e.id}`}>מנוחה (שנ׳) <span className="db-req" aria-hidden="true">*</span></label>
                          <input id={`m-${e.id}`} className="db-input" inputMode="numeric" required value={e.rest} onChange={(ev) => patchEx(gi, ei, { rest: ev.target.value })} /></div>
                      </div>
                      <details className="db-more">
                        <summary>RPE, RIR והערות (לא חובה)</summary>
                        <div className="db-more-grid">
                          <div className="db-field"><label className="db-label" htmlFor={`p-${e.id}`}>RPE</label><input id={`p-${e.id}`} className="db-input" inputMode="decimal" value={e.rpe} onChange={(ev) => patchEx(gi, ei, { rpe: ev.target.value })} /></div>
                          <div className="db-field"><label className="db-label" htmlFor={`i-${e.id}`}>RIR</label><input id={`i-${e.id}`} className="db-input" inputMode="numeric" value={e.rir} onChange={(ev) => patchEx(gi, ei, { rir: ev.target.value })} /></div>
                          <div className="db-field wide"><label className="db-label" htmlFor={`o-${e.id}`}>הערות למתאמנת</label><input id={`o-${e.id}`} className="db-input" value={e.notes} onChange={(ev) => patchEx(gi, ei, { notes: ev.target.value })} /></div>
                        </div>
                      </details>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>
        </section>

        <aside className="db-panel db-lib" aria-labelledby="lib-h">
          <h2 className="db-h2" id="lib-h">ספריית תרגילים</h2>
          <p className="db-muted db-small">הוספה יוצרת קבוצה רגילה בסוף האימון; אפשר לשנות סוג ולהזיז אחר כך.</p>
          <ul>
            {program.library.map((n) => (
              <li key={n}>
                <span className="db-lib-name">{n}</span>
                <button type="button" className="db-btn is-ghost" onClick={() => add(n)} aria-label={`הוספת ${n} לאימון`}><Icon name="plus" size={18} /> הוספה</button>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </Shell>
  );
}
