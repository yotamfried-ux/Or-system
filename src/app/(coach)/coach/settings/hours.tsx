import type { PoolClient } from "pg";
import { hoursLines, hoursShort, rulesOf } from "@/lib/booking-rules";
import { lengths, lengthText } from "@/lib/calendar";
import { asUser } from "@/server/trainee";
import { Choice, ClearHours, HoursEditor } from "./booking-forms";
import { bookingNow } from "./booking-now";
import { See } from "./booking-see";

export const hoursNow = async (db: PoolClient) => hoursShort(rulesOf((await bookingNow(db)).settings).availability);

export async function HoursSection() {
  const { id, settings } = await asUser(bookingNow);
  const hours = rulesOf(settings).availability, minutes = settings.session_minutes ?? 60;
  return <>
    <section className="panel stack" aria-labelledby="wh-t"><h2 id="wh-t">באילו שעות מתאמנת יכולה להעביר אימון איתך</h2>
      {!hours && <p className="banner banner--info">עוד לא נקבעו שעות, ולכן אפשר להעביר אימון לכל שעה פנויה. אחרי שמוסיפים שעות ליום אחד, יום בלי שעות הוא יום סגור.</p>}
      <HoursEditor current={id} hours={hours ?? {}} limited={!!hours} />
      {hours && <ClearHours current={id} />}
      <See lines={hours ? ["אימון עם אור אפשר להעביר רק לשעות האלה:", ...hoursLines(hours)] : ["אפשר להעביר אימון עם אור לכל שעה פנויה."]} />
      <p className="hint">את יכולה לקבוע אימון בכל שעה. אימון עצמאי לא מוגבל בשעות. כלל חדש חל על אימונים שייקבעו מעכשיו.</p>
    </section>
    <section className="panel stack" aria-label="אורך אימון">
      <Choice current={id} name="length" title="כמה זמן נמשך אימון איתך" value={String(minutes)} options={[...new Set([...lengths, minutes])].sort((a, b) => a - b).map((m) => ({ value: String(m), text: lengthText(m), change: { type: "length", minutes: m } }))}
        hint="זה האורך שמופיע באימון חדש בלוח. אפשר לשנות בכל אימון." />
    </section>
  </>;
}
