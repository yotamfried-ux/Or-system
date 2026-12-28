import type { PoolClient } from "pg";
import { daysText, minutesText, rulesOf, traineeLines, type BookingChange, type Rules } from "@/lib/booking-rules";
import { asUser } from "@/server/trainee";
import { Choice, OldRule } from "./booking-forms";
import { bookingNow } from "./booking-now";
import { Fact, See } from "./booking-see";

export async function movesNow(db: PoolClient) {
  const { settings } = await bookingNow(db), far = rulesOf(settings).horizon_days;
  return settings.approval_required ? "רק את מזיזה אימונים איתך" : `המתאמנות מזיזות, ואת מאשרת${far ? `, עד ${daysText(far)} קדימה` : ""}`;
}

const old: { rule: Extract<BookingChange, { type: "drop" }>["rule"]; text: (m: number) => string }[] = [
  { rule: "reschedule_notice_minutes", text: (m) => `אי אפשר להזיז אימון ב־${minutesText(m)} שלפניו.` },
  { rule: "cancel_notice_minutes", text: (m) => `אי אפשר לבטל אימון ב־${minutesText(m)} שלפניו.` },
  { rule: "min_interval_minutes", text: (m) => `בין שני אימונים של אותה מתאמנת עוברות לפחות ${minutesText(m)}.` },
];
/** The usual answers, and whatever is stored besides them. */
const list = (usual: number[], stored: number | undefined) => [...new Set([...usual, ...(stored ? [stored] : [])])].sort((a, b) => a - b);

export async function MovesSection() {
  const { id, settings } = await asUser(bookingNow);
  const rules: Rules = rulesOf(settings), asks = !!settings.approval_required;
  const kept = old.filter((x) => rules[x.rule]);
  return <>
    <section className="panel stack" aria-labelledby="mv-t"><h2 id="mv-t">אימון איתך</h2>
      <Choice current={id} name="mover" title="מי מזיזה אימון" value={asks ? "me" : "self"} options={[
        { value: "self", text: "המתאמנת, ואני מאשרת", change: { type: "mover", asks: false } }, { value: "me", text: "רק אני", change: { type: "mover", asks: true } }]} />
      <p className="hint">{asks ? "מתאמנת שרוצה להזיז אימון כותבת לך, ואת קובעת לה מועד חדש." : "האימון עובר מיד למועד החדש, הזמן נשמר לה, והבקשה מחכה לאישור שלך. אם לא תאשרי, הוא חוזר למועד הקודם."}</p>
      {!asks && <>
        <Choice current={id} name="lead" title="כמה זמן מראש צריך להיות המועד החדש" value={String(rules.min_lead_minutes || "")} options={[{ value: "", text: "בלי הגבלה", change: { type: "lead", minutes: null } },
          ...list([120, 720, 1440, 2880], rules.min_lead_minutes).map((m) => ({ value: String(m), text: `לפחות ${minutesText(m)}`, change: { type: "lead", minutes: m } as const }))]} />
        <Choice current={id} name="far" title="עד כמה קדימה אפשר להזיז" value={String(rules.horizon_days ?? "")} options={[{ value: "", text: "בלי הגבלה", change: { type: "far", days: null } },
          ...list([7, 14, 30], rules.horizon_days).map((d) => ({ value: String(d), text: daysText(d), change: { type: "far", days: d } as const }))]} /></>}
      {kept.length > 0 && <div className="stack-sm"><h3>כללים קודמים שעדיין חלים</h3>{kept.map((x) => <OldRule key={x.rule} current={id} text={x.text(rules[x.rule]!)} change={{ type: "drop", rule: x.rule }} />)}</div>}
      <Fact icon="lock"><b>הזזה או ביטול ב־48 השעות שלפני אימון אישי נספרים כאימון.</b> זה כתוב בתקנון שהמתאמנות חתמו עליו, ולכן זה לא משתנה כאן. לפני האישור המתאמנת מקבלת שאלה.</Fact>
      <See lines={traineeLines(rules, { asks, signed: true, hours: true })} />
      <p className="hint">את יכולה להזיז ולבטל תמיד. כלל חדש חל על אימונים שייקבעו מעכשיו, ואימונים שכבר בלוח נשארים בתנאים שלהם.</p>
    </section>
    <section className="panel stack" aria-label="אימון אונליין ואימון קבוצתי">
      <Fact icon="check"><b>אימון אונליין</b> המתאמנת מזיזה ומבטלת מתי שנוח לה.</Fact>
      <Fact icon="users"><b>אימון קבוצתי</b> רק את מזיזה, לכל הקבוצה יחד. ההרשמה, מספר המקומות והאישור נקבעים בכל אימון בלוח.</Fact>
    </section>
  </>;
}
