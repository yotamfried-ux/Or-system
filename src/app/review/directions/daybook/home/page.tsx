import type { Metadata } from "next";
import Link from "next/link";
import { trainee } from "@/review/fixtures";
import { Brand, Icon, Ring, href } from "../shared";

export const metadata: Metadata = { title: "הבית שלי · Daybook" };
const DAY = { done: ["הושלם", "check"], rest: ["מנוחה", "moon"], today: ["היום", "play"], planned: ["מתוכנן", "clock"] } as const;

export default function HomePage() {
  const t = trainee;
  return (
    <main className="db-tmain" id="main">
      <header className="db-ttop">
        <Brand />
        <span className="db-chip is-neutral">מתאמנת</span>
      </header>

      <section aria-labelledby="g">
        <p className="db-eyebrow">יום רביעי</p>
        <h1 className="db-display" id="g">{t.greeting}</h1>
      </section>

      <section className="db-dark" aria-labelledby="n-h">
        <p className="db-eyebrow">האימון להיום</p>
        <div className="db-dark-row">
          <Ring value={t.weekDone / t.weekPlanned} size={96} stroke={9} tone="yellow" label={`${t.weekDone} מתוך ${t.weekPlanned} אימונים השבוע`}>
            <span style={{ fontFamily: "var(--serif)", fontWeight: 700, fontSize: "1.5rem", lineHeight: 1 }}><bdi>{t.weekDone}/{t.weekPlanned}</bdi></span>
          </Ring>
          <div>
            <h2 className="db-h2" id="n-h">{t.next.title}</h2>
            <p className="db-muted">{t.next.meta}</p>
          </div>
        </div>
        <Link href={href("workout")} className="db-btn is-yellow is-lg">התחלת אימון <Icon name="arrowStart" size={22} /></Link>
      </section>

      <section aria-labelledby="w-h">
        <h2 className="db-h2" id="w-h" style={{ marginBottom: "1rem" }}>השבוע שלי</h2>
        <ol className="db-path">
          {t.weekDays.map((d) => {
            const [txt, ic] = DAY[d.state];
            return (
              <li key={d.d} className={`db-day is-${d.state}`} aria-current={d.state === "today" ? "date" : undefined}>
                <span className="db-day-dot"><Icon name={ic} size={18} /></span>
                <span>{d.d}</span>
                <span className="sr-only">{txt}</span>
              </li>
            );
          })}
        </ol>
        <p className="db-legend"><span>מלא — הושלם</span><span>אפור — מנוחה, חלק מהתוכנית</span><span>מקווקו — מתוכנן</span></p>
      </section>

      <section aria-labelledby="c-h" className="db-note">
        <h2 className="db-eyebrow" id="c-h">הערה מאור</h2>
        <p className="q">{t.next.coachNote}</p>
      </section>

      <section aria-labelledby="t-h">
        <h2 className="db-h2" id="t-h" style={{ marginBottom: "1rem" }}>משימות קטנות</h2>
        <ul className="db-tasks">
          {t.tasks.map((k, i) => (
            <li key={k.title} className="db-task">
              <span className="db-task-ico"><Icon name={i === 0 ? "clipboard" : "camera"} /></span>
              <span className="db-task-body"><strong>{k.title}</strong><span className="db-muted db-small">{k.due}</span></span>
              <button type="button" className="db-btn">{k.action}</button>
            </li>
          ))}
        </ul>
      </section>

      <p className="db-calm">
        <span className="db-task-ico"><Icon name="moon" /></span>
        <span><strong>{t.consistency}</strong><br /><span className="db-muted db-small">ימי מנוחה הם חלק מהתוכנית, לא הפסקה ממנה.</span></span>
      </p>
    </main>
  );
}
