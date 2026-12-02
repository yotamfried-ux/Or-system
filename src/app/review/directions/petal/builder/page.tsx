import { CoachShell, Icon } from "../ui";
import { program } from "@/review/fixtures";

export const metadata = { title: "Petal · בניית תוכנית" };
const groupLabel = { regular: "תרגיל רגיל", superset: "סופר-סט · מבצעים ברצף", drop_set: "דרופ-סט · הורדת משקל בין סבבים", giant_set: "ג׳ייאנט-סט" } as const;

export default function Page() {
  const w = program.workouts[0];
  return (
    <CoachShell current="builder">
      <header className="p-head">
        <div><p>{program.classification} · <span className="num">גרסה {program.version}</span> · טיוטה</p><h1>{program.name}</h1></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn--quiet">שמירה כתבנית</button>
          <button className="btn btn--primary">פרסום גרסה {program.version + 1}</button>
        </div>
      </header>
      <div className="builder">
        <section className="panel" aria-labelledby="w-a">
          <div className="panel__title"><h2 id="w-a">{w.name}</h2><span>סטים, חזרות ומנוחה הם חובה</span></div>
          {w.groups.map((g, gi) => (
            <div key={gi} className={`bgroup ${g.type !== "regular" ? "bgroup--linked" : ""}`}>
              {g.type !== "regular" && <div className="bgroup__label"><Icon name="swap" size={16} />{groupLabel[g.type]}</div>}
              {g.exercises.map((e, ei) => (
                <div className="brow" key={ei}>
                  <div className="brow__name">{e.name}</div>
                  <div className="field"><label htmlFor={`s${gi}${ei}`}>סטים</label><input id={`s${gi}${ei}`} defaultValue={e.sets} inputMode="numeric" /></div>
                  <div className="field"><label htmlFor={`r${gi}${ei}`}>חזרות</label><input id={`r${gi}${ei}`} defaultValue={e.reps} /></div>
                  <div className="field"><label htmlFor={`m${gi}${ei}`}>מנוחה (שנ׳)</label><input id={`m${gi}${ei}`} defaultValue={e.rest} inputMode="numeric" /></div>
                  <div className="field"><label htmlFor={`p${gi}${ei}`}>RPE (רשות)</label><input id={`p${gi}${ei}`} defaultValue={e.rpe} inputMode="decimal" /></div>
                  <div className="reorder">
                    <button className="iconbtn" aria-label={`הזזת ${e.name} למעלה`}><Icon name="up" /></button>
                    <button className="iconbtn" aria-label={`הזזת ${e.name} למטה`}><Icon name="down" /></button>
                  </div>
                </div>
              ))}
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
            <button className="btn btn--quiet btn--sm"><Icon name="plus" />תרגיל</button>
            <button className="btn btn--quiet btn--sm"><Icon name="swap" />קיבוץ לסופר-סט</button>
          </div>
        </section>
        <aside className="panel library" aria-labelledby="lib">
          <div className="panel__title"><h2 id="lib">מאגר תרגילים</h2></div>
          <label className="search"><Icon name="search" /><span className="sr-only">חיפוש תרגיל</span><input type="search" placeholder="חיפוש תרגיל" /></label>
          <ul>{program.library.map((x) => <li key={x}><button>{x}<Icon name="plus" size={18} /></button></li>)}</ul>
        </aside>
      </div>
    </CoachShell>
  );
}
