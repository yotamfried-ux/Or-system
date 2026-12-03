import Link from "next/link";
import { trainee } from "@/review/fixtures";
import { Brand, Icon } from "../_c/icons";

export const metadata = { title: "הבית שלי · Tempo" };

const stateMeta = {
  done: { label: "בוצע", icon: "check" },
  rest: { label: "מנוחה", icon: "moon" },
  today: { label: "היום", icon: "bolt" },
  planned: { label: "מתוכנן", icon: "flag" },
} as const;

export default function HomePage() {
  const days = trainee.weekDays;
  const n = (s: string) => days.filter((d) => d.state === s).length;
  return (
    <div className="t-trainee">
      <header className="t-thead">
        <Brand />
        <Link className="t-link" href="#">התוכנית שלי</Link>
      </header>
      <main id="main" className="t-tmain">
        <section className="t-greet" aria-labelledby="h1">
          <p className="t-eyebrow">השבוע שלך</p>
          <h1 id="h1" className="t-display t-display--xl">{trainee.greeting}</h1>
        </section>

        <section className="t-start" aria-labelledby="sh">
          <p className="t-eyebrow t-eyebrow--lime">האימון של היום</p>
          <h2 id="sh" className="t-display">{trainee.next.title}</h2>
          <p className="t-start__meta"><Icon name="clock" size={18} /> {trainee.next.meta}</p>
          <Link href="/review/directions/tempo/workout" className="t-btn t-btn--lime t-btn--xl"><Icon name="play" size={22} filled /> התחילי אימון</Link>
          <p className="t-start__soft">אפשר לעצור באמצע ולסיים חלקית. גם זה נחשב.</p>
        </section>

        <section aria-labelledby="ph" className="t-pathwrap">
          <div className="t-sechead"><h2 id="ph" className="t-h2">המסלול השבועי</h2></div>
          <ol className="t-path">
            {days.map((d) => {
              const m = stateMeta[d.state];
              return (
                <li key={d.d} className={`t-leg t-leg--${d.state}`} aria-current={d.state === "today" ? "date" : undefined}>
                  <span className="t-leg__day">{d.d}</span>
                  <span className="t-leg__ico"><Icon name={m.icon} size={22} /></span>
                  <span className="t-leg__lbl">{m.label}</span>
                </li>
              );
            })}
          </ol>
          <p className="t-path__sum">
            <bdi>{n("done")}</bdi> אימונים בוצעו, היום ועוד <bdi>{n("planned")}</bdi> בהמשך השבוע. ימי המנוחה הם חלק מהתוכנית, לא הפסקה ממנה.
          </p>
        </section>

        <section className="t-note" aria-labelledby="nh">
          <h2 id="nh" className="t-eyebrow"><Icon name="message" size={16} /> הערה מאור</h2>
          <p className="t-note__text">{trainee.next.coachNote}</p>
        </section>

        <section aria-labelledby="th">
          <div className="t-sechead"><h2 id="th" className="t-h2">משימות</h2></div>
          <ul className="t-tasks">
            {trainee.tasks.map((t) => (
              <li key={t.title}>
                <div><h3>{t.title}</h3><p className="t-muted">{t.due}</p></div>
                <button type="button" className="t-btn t-btn--outline">{t.action}</button>
              </li>
            ))}
          </ul>
        </section>

        <section className="t-calm" aria-labelledby="ch">
          <h2 id="ch" className="t-eyebrow"><Icon name="heart" size={16} /> בקצב שלך</h2>
          <p className="t-calm__big"><bdi>{trainee.consistency}</bdi></p>
          <p className="t-muted">שבוע שקט יותר לא מוריד כלום ממה שכבר בנית.</p>
        </section>
      </main>
    </div>
  );
}
