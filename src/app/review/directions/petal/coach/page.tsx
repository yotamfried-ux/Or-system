import { CoachShell, Icon } from "../ui";
import { agenda, attention, coach, week } from "@/review/fixtures";

export const metadata = { title: "Petal · היום שלי" };

const markFor = { pain: "alert", checkin: "file", membership: "clock", health: "heart" } as const;

export default function Page() {
  return (
    <CoachShell current="coach">
      <header className="p-head">
        <div>
          <p>{coach.date}</p>
          <h1>{coach.greeting}</h1>
        </div>
        <a className="btn btn--primary" href="#invite"><Icon name="plus" />הזמנת מתאמנת</a>
      </header>

      <section aria-label="תמונת מצב שבועית" className="tiles">
        <div className="tile tile--zest"><span>דורש טיפול היום</span><b className="num">{attention.length}</b></div>
        <div className="tile tile--sky"><span>אימונים שבוצעו השבוע</span><b className="num"><bdi>{week.done}/{week.planned}</bdi></b></div>
        <div className="tile tile--peri"><span>שאלונים לקריאה</span><b className="num">{week.checkinsDue}</b></div>
        <div className="tile tile--ink"><span>לקוחות פעילות</span><b className="num">{week.activeClients}</b></div>
      </section>

      <div className="p-dash">
        <section className="panel" aria-labelledby="q-title">
          <div className="panel__title"><h2 id="q-title">דורש את תשומת ליבך</h2><span>לפי דחיפות</span></div>
          <ul className="queue">
            {attention.map((a) => (
              <li key={a.id}>
                <span className={`queue__mark ${a.kind === "pain" ? "queue__mark--pain" : a.kind === "membership" ? "queue__mark--focus" : ""}`}>
                  <Icon name={markFor[a.kind]} label={a.kind === "pain" ? "דחוף" : undefined} />
                </span>
                <div>
                  <div className="queue__who">{a.who}</div>
                  <div className={`queue__what ${a.kind === "pain" ? "queue__what--pain" : ""}`}>{a.kind === "pain" ? "דחוף · " : ""}{a.what}</div>
                  {a.when && <div className="queue__when">{a.when}</div>}
                </div>
                <a className={`btn btn--sm ${a.kind === "pain" ? "btn--primary" : "btn--quiet"}`} href="#">{a.action}</a>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel" aria-labelledby="ag-title">
          <div className="panel__title"><h2 id="ag-title">היום בסטודיו</h2><span className="num">3 מפגשים</span></div>
          <ul className="agenda">
            {agenda.map((e) => (
              <li key={e.time} className={e.kind === "group" ? "is-group" : ""}>
                <time className="num">{e.time}</time>
                <div><b>{e.title}</b><small>{e.place}</small></div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </CoachShell>
  );
}
