"use client";
import { Choices, See, Switch, useAutosave } from "@/components/ui/choices";
import { saveReminders } from "./reminders-actions";

export type ReminderSettings = { workout_lead: "off" | "day" | "hours"; workout_changes: boolean; followup: boolean; measurements: boolean; revision: number };

export function RemindersForm({ value }: { value: ReminderSettings }) {
  const { value: v, change, error } = useAutosave(value, (next, saved) => saveReminders(saved.revision, next));
  return <>
    <section className="panel set-card" aria-labelledby="rw-t">
      <h2 id="rw-t">לפני אימון</h2>
      <Choices legend="מתי לשלוח תזכורת במייל" value={v.workout_lead} change={(workout_lead) => change({ ...v, workout_lead })}
        options={[["day", "יום לפני"], ["hours", "שלוש שעות לפני"], ["off", "בלי תזכורת"]]} />
      <See>{v.workout_lead === "off" ? <p>לא מגיעה תזכורת לאימון. המועדים מופיעים בלוח השנה באפליקציה.</p>
        : v.workout_lead === "day" ? <p>יום לפני האימון, משעה <bdi className="num">09:00</bdi>, מגיע מייל: ״יש לך אימון מחר בשעה <bdi className="num">18:00</bdi>״.</p>
        : <p>שלוש שעות לפני האימון מגיע מייל: ״יש לך אימון היום בשעה <bdi className="num">18:00</bdi>״. לאימון של הבוקר המייל מגיע בערב שלפני.</p>}</See>
      <p className="meta">התזכורת נשלחת גם לאימון עצמאי, אם נקבעה לו שעה.</p>
    </section>
    <section className="panel set-card" aria-labelledby="rc-t">
      <h2 id="rc-t">כשמועד משתנה</h2>
      <Switch label="לשלוח מייל כשאני מזיזה או מבטלת אימון" on={v.workout_changes} change={(workout_changes) => change({ ...v, workout_changes })} />
      <See>{v.workout_changes ? <p>המייל יוצא חמש דקות אחרי השינוי האחרון. כמה שינויים ברצף מגיעים במייל אחד, ושינוי שהחזרת לא נשלח.</p>
        : <p>לא מגיע מייל על שינוי. המועד החדש מופיע בלוח השנה באפליקציה.</p>}</See>
    </section>
    <section className="panel set-card" aria-labelledby="rq-t">
      <h2 id="rq-t">שאלונים ומדידות</h2>
      <Switch label="לשלוח מייל כששאלון מעקב מחכה" on={v.followup} change={(followup) => change({ ...v, followup })} />
      <hr className="set-rule" />
      <Switch label="לשלוח מייל כשהגיע הזמן למדידה" on={v.measurements} change={(measurements) => change({ ...v, measurements })} />
      <See><p>{v.followup || v.measurements ? "כמה דברים שמחכים באותו יום מגיעים במייל אחד." : "השאלונים והמדידות מופיעים רק באפליקציה."}</p></See>
    </section>
    {error}
    <p className="meta">בלילה לא נשלחים מיילים, חוץ משינוי באימון שמתחיל בבוקר מוקדם. כל אחד יכול להפסיק את התזכורות בחשבון שלו, או בקישור שבתחתית המייל.</p>
  </>;
}
