import type { PoolClient } from "pg";
import { UndoProvider } from "@/components/ui/undo-bar";
import { emailConfigured } from "@/server/email";
import { asUser } from "@/server/trainee";
import { RemindersForm, type ReminderSettings } from "./reminders-form";

const read = async (db: PoolClient) => (await db.query<{ v: ReminderSettings }>("select or_private.my_reminder_settings() v")).rows[0].v;

/** One line for the list of settings. */
export async function remindersNow(db: PoolClient): Promise<string> {
  const v = await read(db);
  return `${{ off: "בלי תזכורת לאימון", day: "תזכורת יום לפני אימון", hours: "תזכורת שלוש שעות לפני אימון" }[v.workout_lead]}${v.workout_changes ? ", ומייל כשמועד משתנה" : ""}`;
}

export async function RemindersSection() {
  return <UndoProvider><div className="stack" style={{ gap: 20 }}>
    {!emailConfigured() && <p className="banner banner--warn">שליחת המיילים עוד לא הופעלה. אפשר לבחור עכשיו, והמיילים יתחילו כשהיא תופעל.</p>}
    <RemindersForm value={await asUser(read)} />
  </div></UndoProvider>;
}
