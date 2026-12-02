"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./icons";

type GType = "regular" | "superset" | "drop_set" | "giant_set";
type Ex = { id: string; name: string; sets: string; reps: string; rest: string; rpe: string; rir: string; notes: string };
type Grp = { id: string; type: GType; exercises: Ex[] };
type Src = { type: "regular" | "superset" | "drop_set"; exercises: { name: string; sets: number; reps: string; rest: number; rpe: string }[] };
type Program = { name: string; classification: string; version: number; workouts: { key: string; name: string; groups: Src[] }[]; library: string[] };

const T: Record<GType, { label: string; hint: string }> = {
  regular: { label: "סט רגיל", hint: "תרגיל אחד, מנוחה בין הסטים" },
  superset: { label: "סופרסט", hint: "תרגילים ברצף, מנוחה רק בסוף הסבב" },
  drop_set: { label: "דרופ סט", hint: "הורדת משקל בין הסטים, בלי הפסקה" },
  giant_set: { label: "ג׳יינט סט", hint: "שלושה תרגילים ויותר ברצף" },
};

const nid = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const mkEx = (name: string, sets = "3", reps = "10", rest = "90", rpe = "", id = nid()): Ex => ({ id, name, sets, reps, rest, rpe, rir: "", notes: "" });

export function BuilderView({ program }: { program: Program }) {
  const w = program.workouts[0];
  const [groups, setGroups] = useState<Grp[]>(() =>
    w.groups.map((g, gi) => ({ id: `g${gi}`, type: g.type, exercises: g.exercises.map((e, ei) => mkEx(e.name, String(e.sets), e.reps, String(e.rest), e.rpe, `e${gi}_${ei}`)) })));
  const [label, setLabel] = useState("הוספת משקל בסקוואט");
  const [published, setPublished] = useState(false);
  const [msg, setMsg] = useState("");
  const [lq, setLq] = useState("");
  const [focus, setFocus] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const uidp = useId();

  useEffect(() => {
    if (!focus) return;
    const el = root.current?.querySelector<HTMLButtonElement>(`[data-mv="${focus}"]`);
    if (el && !el.disabled) el.focus();
    else {
      const alt = root.current?.querySelector<HTMLButtonElement>(`[data-mv="${focus.replace(/:(up|down)$/, (_, d) => (d === "up" ? ":down" : ":up"))}"]`);
      alt?.focus();
    }
    setFocus(null);
  }, [focus, groups]);

  const swap = <T,>(a: T[], i: number, j: number) => { const n = [...a]; [n[i], n[j]] = [n[j], n[i]]; return n; };
  const moveGroup = (gi: number, d: -1 | 1) => {
    const j = gi + d; if (j < 0 || j >= groups.length) return;
    setMsg(`הקבוצה ${T[groups[gi].type].label} הוזזה ${d < 0 ? "למעלה" : "למטה"} למקום ${j + 1} מתוך ${groups.length}`);
    setGroups(swap(groups, gi, j)); setFocus(`${groups[gi].id}:${d < 0 ? "up" : "down"}`); setPublished(false);
  };
  const moveEx = (gi: number, ei: number, d: -1 | 1) => {
    const g = groups[gi]; const j = ei + d; if (j < 0 || j >= g.exercises.length) return;
    setMsg(`${g.exercises[ei].name} הוזז ${d < 0 ? "למעלה" : "למטה"}`);
    setGroups(groups.map((x, k) => (k === gi ? { ...x, exercises: swap(x.exercises, ei, j) } : x)));
    setFocus(`${g.exercises[ei].id}:${d < 0 ? "up" : "down"}`); setPublished(false);
  };
  const upd = (gi: number, ei: number, patch: Partial<Ex>) => { setPublished(false); setGroups(groups.map((g, k) => (k === gi ? { ...g, exercises: g.exercises.map((e, m) => (m === ei ? { ...e, ...patch } : e)) } : g))); };
  const rm = (gi: number, ei: number) => {
    setMsg(`${groups[gi].exercises[ei].name} הוסר מהאימון`); setPublished(false);
    setGroups(groups.map((g, k) => (k === gi ? { ...g, exercises: g.exercises.filter((_, m) => m !== ei) } : g)).filter((g) => g.exercises.length));
  };
  const add = (name: string) => { setMsg(`${name} נוסף בסוף האימון`); setPublished(false); setGroups([...groups, { id: nid(), type: "regular", exercises: [mkEx(name)] }]); };
  const addTo = (gi: number) => { setPublished(false); setMsg("נוסף תרגיל ריק לקבוצה"); setGroups(groups.map((g, k) => (k === gi ? { ...g, exercises: [...g.exercises, mkEx("תרגיל חדש")] } : g))); };

  const total = groups.reduce((n, g) => n + g.exercises.length, 0);
  const lib = program.library.filter((n) => n.includes(lq.trim()));
  const next = program.version + 1;

  return (
    <div ref={root}>
      <header className="t-pagehead t-pagehead--builder">
        <div>
          <p className="t-eyebrow">תוכניות אימון · <bdi>{program.classification}</bdi></p>
          <h1 className="t-display">{program.name}</h1>
          <p className="t-status t-status--draft">{published ? <><Icon name="check" size={16} /> פורסמה גרסה <bdi>{next}</bdi></> : <><Icon name="edit" size={16} /> טיוטה · גרסה פעילה <bdi>{program.version}</bdi></>}</p>
        </div>
        <form className="t-publish" onSubmit={(e) => { e.preventDefault(); setPublished(true); setMsg(`גרסה ${next} פורסמה (הדגמה, לא נשמר בשרת)`); }}>
          <div className="t-field">
            <label htmlFor={`${uidp}v`}>תווית לגרסה <bdi>{next}</bdi></label>
            <input id={`${uidp}v`} value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <button type="submit" className="t-btn t-btn--lime"><Icon name="send" /> פרסום גרסה <bdi>{next}</bdi></button>
        </form>
      </header>
      <p className="sr-only" role="status" aria-live="polite">{msg}</p>
      {msg && <p className="t-toast" aria-hidden="true"><Icon name="check" size={16} /> {msg}</p>}

      <div className="t-build">
        <section aria-labelledby="wk">
          <div className="t-wkhead">
            <span className="t-wkhead__key" aria-hidden="true">{w.key}</span>
            <h2 id="wk" className="t-h2">{w.name}</h2>
            <span className="t-count"><bdi>{total}</bdi> תרגילים · <bdi>{groups.length}</bdi> קבוצות</span>
          </div>
          <p className="t-hint">שדות חובה: סטים, חזרות ומנוחה. דרגת מאמץ והערות הם אופציונליים.</p>
          <ol className="t-groups">
            {groups.map((g, gi) => (
              <li key={g.id} className={`t-group t-group--${g.type}`} aria-label={`קבוצה ${gi + 1}: ${T[g.type].label}`}>
                <div className="t-group__head">
                  <span className="t-group__no" aria-hidden="true">{gi + 1}</span>
                  <div className="t-group__type">
                    <label htmlFor={`${g.id}t`} className="t-group__label"><Icon name={g.exercises.length > 1 || g.type !== "regular" ? "link" : "bolt"} size={16} /> {T[g.type].label}</label>
                    <select id={`${g.id}t`} value={g.type} onChange={(e) => { setPublished(false); setGroups(groups.map((x, k) => (k === gi ? { ...x, type: e.target.value as GType } : x))); }}>
                      {(Object.keys(T) as GType[]).map((k) => <option key={k} value={k}>{T[k].label}</option>)}
                    </select>
                    <p className="t-group__hint">{T[g.type].hint}</p>
                  </div>
                  <div className="t-mv">
                    <button type="button" className="t-icon-btn" data-mv={`${g.id}:up`} disabled={gi === 0} onClick={() => moveGroup(gi, -1)} aria-label={`הזזת הקבוצה ${gi + 1} למעלה`}><Icon name="up" /></button>
                    <button type="button" className="t-icon-btn" data-mv={`${g.id}:down`} disabled={gi === groups.length - 1} onClick={() => moveGroup(gi, 1)} aria-label={`הזזת הקבוצה ${gi + 1} למטה`}><Icon name="down" /></button>
                  </div>
                </div>
                <ol className="t-exs">
                  {g.exercises.map((e, ei) => (
                    <li key={e.id} className="t-ex">
                      <div className="t-ex__top">
                        <div className="t-field t-ex__name">
                          <label htmlFor={`${e.id}n`}>שם התרגיל</label>
                          <input id={`${e.id}n`} value={e.name} onChange={(ev) => upd(gi, ei, { name: ev.target.value })} />
                        </div>
                        <div className="t-mv">
                          <button type="button" className="t-icon-btn" data-mv={`${e.id}:up`} disabled={ei === 0} onClick={() => moveEx(gi, ei, -1)} aria-label={`הזזת ${e.name} למעלה בקבוצה`}><Icon name="up" /></button>
                          <button type="button" className="t-icon-btn" data-mv={`${e.id}:down`} disabled={ei === g.exercises.length - 1} onClick={() => moveEx(gi, ei, 1)} aria-label={`הזזת ${e.name} למטה בקבוצה`}><Icon name="down" /></button>
                          <button type="button" className="t-icon-btn t-icon-btn--rm" onClick={() => rm(gi, ei)} aria-label={`הסרת ${e.name}`}><Icon name="close" /></button>
                        </div>
                      </div>
                      <div className="t-ex__nums">
                        <div className="t-field"><label htmlFor={`${e.id}s`}>סטים <em>חובה</em></label><input id={`${e.id}s`} inputMode="numeric" value={e.sets} onChange={(ev) => upd(gi, ei, { sets: ev.target.value })} required /></div>
                        <div className="t-field"><label htmlFor={`${e.id}r`}>חזרות <em>חובה</em></label><input id={`${e.id}r`} className="ltr" inputMode="text" value={e.reps} onChange={(ev) => upd(gi, ei, { reps: ev.target.value })} required /></div>
                        <div className="t-field"><label htmlFor={`${e.id}m`}>מנוחה בשניות <em>חובה</em></label><input id={`${e.id}m`} inputMode="numeric" value={e.rest} onChange={(ev) => upd(gi, ei, { rest: ev.target.value })} required /></div>
                      </div>
                      <details className="t-more">
                        <summary>פרטים נוספים (אופציונלי)</summary>
                        <div className="t-ex__opt">
                          <div className="t-field"><label htmlFor={`${e.id}p`}>RPE</label><input id={`${e.id}p`} inputMode="decimal" value={e.rpe} onChange={(ev) => upd(gi, ei, { rpe: ev.target.value })} /></div>
                          <div className="t-field"><label htmlFor={`${e.id}i`}>RIR</label><input id={`${e.id}i`} inputMode="numeric" value={e.rir} onChange={(ev) => upd(gi, ei, { rir: ev.target.value })} /></div>
                          <div className="t-field t-ex__notes"><label htmlFor={`${e.id}o`}>הערה למתאמנת</label><input id={`${e.id}o`} value={e.notes} onChange={(ev) => upd(gi, ei, { notes: ev.target.value })} /></div>
                        </div>
                      </details>
                    </li>
                  ))}
                </ol>
                {g.type !== "regular" && g.type !== "drop_set" && <button type="button" className="t-btn t-btn--ghost t-group__add" onClick={() => addTo(gi)}><Icon name="plus" size={18} /> הוספת תרגיל לקבוצה</button>}
              </li>
            ))}
          </ol>
        </section>

        <aside className="t-lib" aria-labelledby="lh">
          <h2 id="lh" className="t-h2">ספריית תרגילים</h2>
          <div className="t-field">
            <label htmlFor={`${uidp}q`}>חיפוש תרגיל</label>
            <div className="t-input-ico"><Icon name="search" /><input id={`${uidp}q`} type="search" value={lq} onChange={(e) => setLq(e.target.value)} /></div>
          </div>
          <ul>
            {lib.map((n) => (
              <li key={n}><span>{n}</span><button type="button" className="t-icon-btn t-icon-btn--add" onClick={() => add(n)} aria-label={`הוספת ${n} לאימון`}><Icon name="plus" /></button></li>
            ))}
          </ul>
          {lib.length === 0 && <p className="t-muted">אין תרגיל בשם הזה בספרייה.</p>}
        </aside>
      </div>
    </div>
  );
}
