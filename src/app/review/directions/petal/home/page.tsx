import { Icon, Petal, TraineeDock } from "../ui";
import { trainee } from "@/review/fixtures";

export const metadata = { title: "Petal · היום" };
const dayLabel = { done: "בוצע", rest: "מנוחה", today: "היום", planned: "מתוכנן" } as const;

export default function Page() {
  return (
    <div className="t-wrap">
      <header className="p-head"><div><p>יום רביעי</p><h1>{trainee.greeting}</h1></div></header>
      <div className="t-grid">
        <section className="hero-card" aria-labelledby="next">
          <div className="hero-card__petals"><Petal size={220} state="rest" /></div>
          <span className="chip chip--focus" style={{ alignSelf: "start" }}>האימון של היום</span>
          <h2 id="next">{trainee.next.title}</h2>
          <p className="meta">{trainee.next.meta}</p>
          <div className="note"><Icon name="chat" /><p><b>מאור:</b> {trainee.next.coachNote}</p></div>
          <a className="btn btn--primary" href="/review/directions/petal/workout" style={{ alignSelf: "start" }}><Icon name="play" />התחלת אימון</a>
        </section>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <section className="panel" aria-labelledby="wk">
            <div className="panel__title"><h2 id="wk">השבוע שלך</h2><span className="num"><bdi>{trainee.weekDone} מתוך {trainee.weekPlanned}</bdi> אימונים</span></div>
            <ol className="weekpath">
              {trainee.weekDays.map((d) => (
                <li key={d.d}><Petal state={d.state === "planned" ? "empty" : d.state} size={34} label={`${d.d}: ${dayLabel[d.state]}`} /><span>{d.d}</span><small>{dayLabel[d.state]}</small></li>
              ))}
            </ol>
            <p style={{ marginTop: 12, color: "var(--ink-2)", fontSize: 14.5 }}>{trainee.consistency}. ימי מנוחה הם חלק מהתוכנית.</p>
          </section>
          <section className="panel" aria-labelledby="tk">
            <div className="panel__title"><h2 id="tk">מחכה לך</h2></div>
            <ul className="tasks">
              {trainee.tasks.map((t) => (
                <li key={t.title}><div><b>{t.title}</b><small>{t.due}</small></div><a className="btn btn--sm btn--quiet" href="#">{t.action}</a></li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      <TraineeDock current="home" />
    </div>
  );
}
