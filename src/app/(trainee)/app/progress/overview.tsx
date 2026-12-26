import Link from "next/link";
import type { ReactNode } from "react";
import { MiniSun, WeekSun } from "@/components/ui/week-sun";
import { Icon } from "@/components/ui/icons";
import { changeText, METRICS, numberText, seriesOf, type MetricKey, type MetricRow } from "@/lib/measurements";
import { comparedWith, dayText, monthText, strengthText, type Strength } from "@/lib/progress";
import { weekText, type WeekProgress } from "@/lib/week-progress";
import { StanceFigure } from "./figures";

export type Week = { start: string; progress: WeekProgress };
export type PhotoMonth = { month: string; angles: number };

/** Weeks from the first one that had anything in it, and always the present one. */
export const begun = (weeks: Week[]) => { const at = weeks.findIndex(({ progress: p }) => p.planned || p.frozen); return at < 0 ? weeks.slice(-1) : weeks.slice(at); };

function Card({ id, title, all, children }: { id: string; title: string; all?: string; children: ReactNode }) {
  return (
    <section className="panel pg-card" aria-labelledby={id}>
      <div className="pg-card__h"><h2 id={id}>{title}</h2>{all && <Link href={`/app/progress?part=${all}`} aria-label={`${title}, הכול`}>הכול</Link>}</div>
      {children}
    </section>
  );
}
const Soft = ({ children }: { children: ReactNode }) => <p className="pg-soft">{children}</p>;
const Fact = ({ name, note, value, unit }: { name: ReactNode; note: ReactNode; value: string; unit: string }) =>
  <li><div><b>{name}</b><span className="muted">{note}</span></div><b className="pg-big"><bdi>{value}</bdi> <small>{unit}</small></b></li>;

/** One sun for each week. A week in a freeze is named, and is not counted. */
export function Suns({ weeks, today }: { weeks: Week[]; today: string }) {
  const past = weeks.slice(0, -1).filter((w) => w.progress.planned), sum = (k: "done" | "planned" | "partial") => past.reduce((n, w) => n + w.progress[k], 0);
  const span = past.length === 1 ? "בשבוע אחד לפני השבוע הזה" : past.length === 2 ? "בשבועיים שלפני השבוע הזה" : `ב־${past.length} השבועות שלפני השבוע הזה`;
  return (
    <>
      <p><b><bdi>{sum("done")}</bdi> מתוך <bdi>{sum("planned")}</bdi> אימונים</b> {span}{sum("partial") > 0 && `, ועוד ${sum("partial") === 1 ? "אימון אחד שבוצע חלקית" : `${sum("partial")} שבוצעו חלקית`}`}.{weeks.some((w) => w.progress.frozen && !w.progress.planned) && " שבוע של הקפאה לא נספר."}</p>
      <ol className="pg-suns">{weeks.map(({ start, progress: p }, i) => {
        const now = i === weeks.length - 1, words = weekText(p, now ? "now" : "past"), day = dayText(start, start);
        return <li key={start}><MiniSun progress={p} />
          <span aria-hidden="true">{p.planned ? <bdi className="num">{p.done}/{p.planned}</bdi> : p.frozen ? <small className="is-word">הקפאה</small> : <small>-</small>}</span>
          <small aria-hidden="true">{now ? "השבוע" : <bdi className="num">{day}</bdi>}</small>
          <span className="sr-only">{now ? "השבוע" : `השבוע של ${dayText(start, today)}`}: {words.title}{words.note && `, ${words.note}`}</span></li>;
      })}</ol>
    </>
  );
}

const shownFirst: MetricKey[] = ["weight", "waist", "hips", "abdomen", "chest", "thigh", "arm", "bodyFat"];

/** The page opens with what changed: what the trainee does first (persistence and strength), then the body and the photos. */
export function Overview({ weeks, strength, rows, hidden, months, wanted, ever, today, card }: {
  weeks: Week[]; strength: Strength[]; rows: MetricRow[]; hidden: boolean; months: PhotoMonth[]; /** What to add to the photos now, or null. */ wanted: string | null; /** There is something to show already. */ ever: boolean; today: string; card: ReactNode;
}) {
  const shown = begun(weeks), week = weeks[weeks.length - 1].progress, words = weekText(week, "now"), active = shown.length > 1 || week.done + week.partial > 0;
  const body = shownFirst.flatMap((key) => { const points = seriesOf(rows, key); return points.length ? [{ key, points }] : []; }).slice(0, 3);
  const most = Math.max(0, ...body.map((b) => b.points.length)), compared = strength.some((s) => s.earlier);
  const first = months.at(-1), last = months[0];
  return (
    <>
      <header className="page-head"><div><h1>ההתקדמות שלי</h1></div></header>
      {ever ? card : <section className="th-hero" aria-labelledby="first-t">
        <svg className="th-hero__sky" viewBox="0 0 640 170" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
          <path d="M170 160a150 150 0 0 1 300 0" fill="none" stroke="#fff" strokeWidth="2" opacity=".7" /><path d="M225 160a95 95 0 0 1 190 0" fill="none" stroke="#fff" strokeWidth="2" opacity=".9" />
          <path d="M265 160a55 55 0 0 1 110 0" fill="#fff" /><path d="M-2000 161h4640" stroke="var(--ink)" strokeWidth="2.5" /></svg>
        <h2 id="first-t" className="display">כאן רואים מה השתנה</h2>
        <p>כל אימון וכל מדידה יוסיפו משהו לדף הזה. אין צורך למלא הכול ביום אחד.</p>
        <div><Link className="btn btn--primary" href="/app/progress?part=measure">מדידה ראשונה</Link></div>
      </section>}
      <div className="pg-cards">
        <Card id="keep-t" title="התמדה" all={shown.length > 1 ? "rhythm" : undefined}>
          {!active ? <Soft>אחרי האימון הראשון תופיע כאן השמש של השבוע.</Soft>
            : shown.slice(0, -1).some((w) => w.progress.planned) ? <Suns weeks={shown} today={today} />
            : <WeekSun progress={week}><b>{words.title}</b>{words.note && <span className="muted">{words.note}</span>}</WeekSun>}
        </Card>
        <Card id="strong-t" title="כוח" all={strength.length ? "strength" : undefined}>
          {!strength.length ? <Soft>אחרי שני אימונים עם אותו תרגיל ועם משקל אפשר יהיה לראות כאן את ההבדל.</Soft> : <>
            <ul className="pg-facts">{strength.slice(0, 3).map((s) => <Fact key={s.id} name={<bdi>{s.name}</bdi>} note={strengthText(s, today)} value={numberText(s.weight)} unit="ק״ג" />)}</ul>
            <p className="meta">המשקל הכבד ביותר באימון האחרון של כל תרגיל{compared ? ", מול חודש קודם" : ". בחודש הבא תופיע כאן השוואה"}.</p></>}
        </Card>
        <Card id="body-t" title="מדידות גוף" all={rows.length || hidden ? "results" : undefined}>
          {!body.length ? <Soft>{hidden && rows.length ? "המשקל מוסתר כאן לפי הבחירה שלך. מדידות אחרות יופיעו כאן." : "המדידה הראשונה היא נקודת ההתחלה. מדידה היא לבחירתך, ואפשר להתקדם גם בלעדיה."}</Soft> : <>
            <ul className="pg-facts">{body.map(({ key, points }) => {
              const now = points[points.length - 1], then = comparedWith(points), m = METRICS.find((x) => x.key === key)!;
              return <Fact key={key} name={m.label} note={then ? `${changeText(key, now.value, then.value)} מאז ${dayText(then.date, today)}` : `נקודת ההתחלה, ${dayText(now.date, today)}`} value={numberText(now.value)} unit={m.unit} />;
            })}</ul>
            {most < 3 && <p className="meta">אחרי שלוש מדידות יופיע קו שמראה את הכיוון.</p>}</>}
        </Card>
        <Card id="photos-t" title="תמונות" all={months.length || wanted ? "photos" : undefined}>
          {wanted && <div className="pg-wanted"><Icon name="camera" size={22} /><div><b>הגיע הזמן לתמונות</b><span className="meta">{wanted}</span></div><Link className="btn btn--sm btn--quiet" href={`/app/progress?part=photos#photos-${today.slice(0, 7)}`}>הוספה</Link></div>}
          {!first || !last ? <Soft>תמונות נשארות אצלך. אור רואה רק מה שבחרת לשתף.</Soft>
            : first === last ? <Soft>יש תמונות מחודש אחד, {monthText(first.month, today)}. אחרי החודש הבא אפשר יהיה לראות שתי תמונות זו לצד זו.</Soft>
            : <><Link className="pg-pair" href="/app/progress?part=photos#gallery" aria-label={`השוואת התמונות של ${monthText(first.month, today)} ושל ${monthText(last.month, today)}`}>
              {[first, last].map((m) => <span key={m.month}><StanceFigure angle="front" />{monthText(m.month, today)}</span>)}</Link>
              <p className="meta">הציור במקום התמונה. התמונות עצמן נפתחות רק בלחיצה.</p></>}
        </Card>
      </div>
      {!ever && <p className="meta"><Link href="/app/progress?part=results">הגדרות המדידות</Link></p>}
    </>
  );
}
