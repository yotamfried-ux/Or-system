import Link from "next/link";
import { StartWorkoutButton } from "@/app/(trainee)/app/start-button";
import { Icon } from "@/components/ui/icons";
import { dayShort, formatDate, formatShortDate, formatTime } from "@/lib/dates";
import "@fontsource-variable/frank-ruhl-libre";
import "@fontsource-variable/rubik";
import "@fontsource/suez-one";
import "@fontsource-variable/assistant";
import "./trainee-today.css";

export type DayCell = { date: string; count: number; key: string; label: string };
export type TodayData = {
  firstName: string; today: string; planned: number; done: number; partial: number; healthState: string | null; days: DayCell[];
  next: { id: string; at: string; name: string; resume: boolean; isToday: boolean } | null;
  later: { id: string; at: string; name: string }[]; note: string | null; checkin: { id: string; overdue: boolean; date: string } | null;
};

function HealthBanner({ s }: { s: string | null }) {
  if (s !== "declaration_expired" && s !== "declaration_required") return null;
  return <p className="banner banner--urgent" role="status"><Icon name="alert" />{s === "declaration_required" ? "עוד לא נחתמה הצהרת בריאות." : "הצהרת הבריאות שלך אינה בתוקף."} <Link href="/app/account/health">לחתימה על ההצהרה</Link></p>;
}

/** Week as text: always visible, so no state depends on shape or colour alone. */
function WeekText({ d, className }: { d: TodayData; className: string }) {
  return (
    <ol className={className} aria-label="ימי השבוע">
      {d.days.map((x) => <li key={x.date} className={`is-${x.key}`} aria-current={x.date === d.today ? "date" : undefined}><b>{dayShort(x.date)}</b><span>{x.label}</span></li>)}
    </ol>
  );
}

function Later({ d }: { d: TodayData }) {
  return (
    <section aria-labelledby="t-later" className="vt-sec">
      <div className="vt-sec__h"><h2 id="t-later">בהמשך</h2><Link href="/app/calendar">ללוח המלא</Link></div>
      {d.later.length === 0 ? <p className="vt-muted">אין עוד אימונים משובצים. אור משבצת את הבאים בלוח.</p> : (
        <ol className="vt-timeline">{d.later.map((x) => <li key={x.id}><span className="vt-timeline__when"><b>{formatDate(x.at, { weekday: "long" })}</b> <span className="num">{formatShortDate(x.at)} · {formatTime(x.at)}</span></span><span className="vt-timeline__what">{x.name}</span></li>)}</ol>
      )}
    </section>
  );
}

function Tasks({ d }: { d: TodayData }) {
  return (
    <section aria-labelledby="t-tasks" className="vt-sec">
      <div className="vt-sec__h"><h2 id="t-tasks">מחכה לך</h2></div>
      <ul className="vt-rows">
        {d.checkin && <li><span><b>שאלון מעקב</b><small>{d.checkin.overdue ? "המועד עבר — אפשר עדיין למלא" : `מתאריך ${formatShortDate(d.checkin.date + "T12:00:00Z")}`}</small></span><Link className="btn btn--sm btn--quiet" href={`/app/checkin/${d.checkin.id}`}>למילוי</Link></li>}
        <li><span><b>מדידה או תמונות התקדמות</b><small>משקל והיקפים, פעם בכמה שבועות</small></span><Link className="btn btn--sm btn--quiet" href="/app/progress">להתקדמות</Link></li>
      </ul>
    </section>
  );
}

/** H-B: the week is an instrument — one dial, display numerals, text equivalent below. */
function Dial({ d }: { d: TodayData }) {
  const R = 138, C = 160, gap = 4; const seg = 360 / 7;
  const arc = (i: number) => {
    // RTL: Sunday starts at the top and the week runs counter-clockwise (toward the reading direction).
    const a0 = (-90 - i * seg - gap / 2) * Math.PI / 180, a1 = (-90 - (i + 1) * seg + gap / 2) * Math.PI / 180;
    return `M ${C + R * Math.cos(a0)} ${C + R * Math.sin(a0)} A ${R} ${R} 0 0 0 ${C + R * Math.cos(a1)} ${C + R * Math.sin(a1)}`;
  };
  return (
    <figure className="vb-dial" aria-labelledby="vb-dial-cap">
      <svg viewBox="0 0 320 320" aria-hidden="true" focusable="false">
        <circle cx={C} cy={C} r={R - 26} className="vb-dial__inner" />
        {d.days.map((x, i) => <path key={x.date} d={arc(i)} className={`vb-dial__seg is-${x.key}`} />)}
        {d.days.map((x, i) => { const a = (-90 - (i + 0.5) * seg) * Math.PI / 180; return <text key={x.date + "t"} x={C + (R + 0) * Math.cos(a)} y={C + (R + 0) * Math.sin(a) + 4} className="vb-dial__day">{dayShort(x.date)}</text>; })}
      </svg>
      <figcaption id="vb-dial-cap" className="vb-dial__center"><span className="vb-num">{d.done}<span className="vb-num__of">/{d.planned}</span></span><span>אימונים השבוע{d.partial ? ` · ${d.partial} חלקי` : ""}</span></figcaption>
    </figure>
  );
}

export function TraineeTodayAlt({ v, d }: { v: "a" | "b" | "c"; d: TodayData }) {
  const n = d.next;
  if (v === "a") return (
    <div className="va-today">
      <HealthBanner s={d.healthState} />
      <section className="va-hero" aria-labelledby="t-next">
        <figure className="va-hero__img">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/temp-imagery/studio.jpg" alt="" /><figcaption className="tmp-label">תמונה זמנית</figcaption></figure>
        <div className="va-hero__copy">
          <p className="va-hello">היי {d.firstName} · <span className="num">{formatDate(new Date(), { weekday: "long", day: "numeric", month: "long" })}</span></p>
          {n ? <>
            <p className={`vb-kicker ${n.isToday ? "is-now" : ""}`}>{n.isToday ? "האימון של היום" : `האימון הבא · ${formatDate(n.at, { weekday: "long" })}`}</p>
            <h1 id="t-next" className="va-title">{n.name}</h1>
            <p className="vb-when num">{!n.isToday && <>{formatShortDate(n.at)} · </>}{formatTime(n.at)}</p>
            <StartWorkoutButton calendarWorkoutId={n.id} resume={n.resume} />
          </> : <><h1 id="t-next" className="va-title">אין אימון מתוכנן כרגע</h1><p>כשאור תשבץ אימון, הוא יופיע כאן.</p></>}
        </div>
      </section>
      {d.note && <blockquote className="vb-quote va-quote"><p>{d.note}</p><footer>— אור, <Link href="/app/messages">בהודעות</Link></footer></blockquote>}
      <section className="va-week" aria-label="השבוע"><Dial d={d} /><WeekText d={d} className="vb-weektext" /></section>
      <div className="vb-cols"><Later d={d} /><Tasks d={d} /></div>
    </div>
  );
  if (v === "b") return (
    <div className="vb-today">
      <header className="vb-head"><p className="num">{formatDate(new Date())}</p><h1>היי {d.firstName}</h1></header>
      <HealthBanner s={d.healthState} />
      <section className="vb-hero" aria-labelledby="t-next">
        <Dial d={d} />
        <div className="vb-hero__copy">
          {n ? <>
            <p className={`vb-kicker ${n.isToday ? "is-now" : ""}`}>{n.isToday ? "האימון של היום" : `האימון הבא · ${formatDate(n.at, { weekday: "long" })}`}</p>
            <h2 id="t-next" className="vb-title">{n.name}</h2>
            <p className="vb-when num">{!n.isToday && <>{formatShortDate(n.at)} · </>}{formatTime(n.at)}</p>
            <StartWorkoutButton calendarWorkoutId={n.id} resume={n.resume} />
          </> : <><h2 id="t-next" className="vb-title">אין אימון מתוכנן כרגע</h2><p>כשאור תשבץ אימון, הוא יופיע כאן. אפשר לכתוב לה <Link href="/app/messages">בהודעות</Link>.</p></>}
          {d.note && <blockquote className="vb-quote"><p>{d.note}</p><footer>— אור, <Link href="/app/messages">בהודעות</Link></footer></blockquote>}
        </div>
      </section>
      <WeekText d={d} className="vb-weektext" />
      <div className="vb-cols"><Later d={d} /><Tasks d={d} /></div>
    </div>
  );
  const field = !n ? "rest" : n.isToday ? "now" : "schedule";
  const big = !n ? "מנוחה" : n.isToday ? "היום" : formatDate(n.at, { weekday: "long" });
  return (
    <div className="vc-today">
      <HealthBanner s={d.healthState} />
      <section className={`vc-field is-${field}`} aria-labelledby="t-next">
        <p className="vc-hello">היי {d.firstName} · <span className="num">{formatDate(new Date(), { day: "numeric", month: "long" })}</span></p>
        <p className="vc-big" aria-hidden="true">{big}</p>
        <h1 id="t-next" className="vc-title">{n ? n.name : "אין אימון מתוכנן כרגע"}</h1>
        {n ? <><p className="vc-when num">{!n.isToday && <>{formatShortDate(n.at)} · </>}{formatTime(n.at)}</p><div className="vc-cta"><StartWorkoutButton calendarWorkoutId={n.id} resume={n.resume} /></div></> : <p>כשאור תשבץ אימון, הוא יופיע כאן.</p>}
        <svg className="vc-shape" viewBox="0 0 200 200" aria-hidden="true" focusable="false"><path d="M100 8c34 0 52 26 70 50s28 58 6 86-58 48-90 46-60-26-72-58S10 70 30 44 66 8 100 8z" /></svg>
      </section>
      {d.note && <p className="vc-note"><b>מאור:</b> {d.note}</p>}
      <section aria-label="השבוע" className="vc-week"><div className="vc-week__sum"><span className="num">{d.done}/{d.planned}</span> אימונים השבוע{d.partial ? ` · ${d.partial} חלקי` : ""}</div><WeekText d={d} className="vc-weektext" /></section>
      <div className="vc-cols"><Later d={d} /><Tasks d={d} /></div>
    </div>
  );
}
