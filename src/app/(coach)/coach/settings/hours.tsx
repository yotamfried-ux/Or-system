import type { PoolClient } from "pg";
import { hoursLines, hoursShort, rulesOf } from "@/lib/booking-rules";
import { usualLengths } from "@/lib/calendar";
import { asUser } from "@/server/trainee";
import { ClearHours, HoursEditor, LengthsEditor } from "./booking-forms";
import { bookingNow } from "./booking-now";
import { See } from "./booking-see";

export const hoursNow = async (db: PoolClient) => hoursShort(rulesOf((await bookingNow(db)).settings).availability);

export async function HoursSection() {
  const { id, settings } = await asUser(bookingNow);
  const hours = rulesOf(settings).availability;
  return <>
    <section className="panel stack" aria-labelledby="wh-t"><h2 id="wh-t">באילו שעות מתאמנת יכולה להעביר אימון איתך</h2>
      {!hours && <p className="banner banner--info">עוד לא נקבעו שעות, ולכן אפשר להעביר אימון לכל שעה פנויה. אחרי שמוסיפים שעות ליום אחד, יום בלי שעות הוא יום סגור.</p>}
      <HoursEditor current={id} hours={hours ?? {}} limited={!!hours} />
      {hours && <ClearHours current={id} />}
      <See lines={hours ? ["אימון פרונטלי אפשר להעביר רק לשעות האלה:", ...hoursLines(hours)] : ["אפשר להעביר אימון פרונטלי לכל שעה פנויה."]} />
      <p className="hint">את יכולה לקבוע אימון בכל שעה. אימון אונליין לא מוגבל בשעות. כלל חדש חל על אימונים שייקבעו מעכשיו.</p>
    </section>
    <section className="panel stack" aria-labelledby="wl-t"><h2 id="wl-t">כמה זמן נמשך אימון איתך</h2>
      <p className="hint">אלה האורכים שמופיעים לבחירה כשקובעים אימון. באימון חדש מסומן האורך הרגיל, ובכל אימון אפשר לכתוב גם אורך אחר.</p>
      <LengthsEditor current={id} {...usualLengths(settings)} />
    </section>
  </>;
}
