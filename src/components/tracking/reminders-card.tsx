"use client";
import Link from "next/link";
import { useAutosave } from "@/components/ui/choices";
import { saveTraineeReminders } from "./actions";
import { LeadsEditor } from "./leads-editor";

/** What or_private.trainee_reminders answers. `own` null: as for everyone. */
export type TraineeReminders = { revision: number; own: string[] | null; general: string[] };

/** The reminders before a workout of one trainee. */
export function RemindersCard({ rel, value, mail }: { rel: string; value: TraineeReminders; mail: boolean }) {
  const { value: v, change, error } = useAutosave(value, (next, saved) => saveTraineeReminders(rel, saved.revision, next.own));
  return <section className="panel set-card" id="reminders" aria-labelledby="rw-t">
    <h2 id="rw-t">תזכורות לפני אימון</h2>
    {!mail && <p className="banner banner--warn">שליחת המיילים עוד לא הופעלה. אפשר לבחור עכשיו, והמיילים יתחילו כשהיא תופעל.</p>}
    <LeadsEditor value={v.own} general={v.general} save={(own) => change({ ...v, own })} />
    {error}
    <p className="meta">תזכורת שנופלת בלילה מגיעה בערב שלפני. מי שהפסיק/ה תזכורות בחשבון לא מקבל/ת אותן. <Link className="tap" href="/coach/settings/reminders">התזכורות של כולם</Link></p>
  </section>;
}
