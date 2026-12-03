import { CoachShell, Icon } from "../ui";
import { clients } from "@/review/fixtures";

export const metadata = { title: "Petal · הלקוחות שלי" };

const chip = {
  attention: ["chip chip--urgent", "alert"], checkin: ["chip chip--focus", "file"], ending: ["chip chip--focus", "clock"],
  health: ["chip chip--urgent", "heart"], ok: ["chip chip--ok", "check"], invited: ["chip chip--info", "send"],
} as const;

export default function Page() {
  const filters = [["הכול", clients.length], ["דורשות טיפול", 3], ["מסגרת מסתיימת", 1], ["הוזמנו", 1]] as const;
  return (
    <CoachShell current="clients">
      <header className="p-head">
        <div><h1>הלקוחות שלי</h1><p>רשימה אחת לכל המתאמנות, עם מה שחשוב עכשיו.</p></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a className="btn btn--quiet" href="#export"><Icon name="download" />ייצוא לאקסל</a>
          <a className="btn btn--primary" href="#invite"><Icon name="plus" />הזמנת מתאמנת</a>
        </div>
      </header>
      <div className="toolbar">
        <label className="search"><Icon name="search" /><span className="sr-only">חיפוש מתאמנת</span><input type="search" placeholder="חיפוש לפי שם" /></label>
      </div>
      <div className="filters" role="group" aria-label="סינון">
        {filters.map(([label, n], i) => (
          <button key={label} className="filter" aria-pressed={i === 0}>{label}<span className="num">{n}</span></button>
        ))}
      </div>
      <table className="ctable">
        <caption className="sr-only">רשימת מתאמנות</caption>
        <thead><tr><th scope="col">שם</th><th scope="col">סטטוס</th><th scope="col">מסלול</th><th scope="col">השבוע</th><th scope="col">אימון אחרון</th><th scope="col">סיום מסגרת</th></tr></thead>
        <tbody>
          {clients.map((c) => {
            const [cls, icon] = chip[c.status];
            return (
              <tr key={c.id}>
                <td><a href="#profile"><bdi>{c.name}</bdi></a></td>
                <td><span className={cls}><Icon name={icon} size={15} />{c.statusLabel}</span></td>
                <td data-k="מסלול">{c.plan}</td>
                <td data-k="השבוע" className="num"><bdi>{c.adherence}</bdi></td>
                <td data-k="אימון אחרון">{c.lastWorkout}</td>
                <td data-k="סיום" className="num"><bdi>{c.ends}</bdi></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </CoachShell>
  );
}
