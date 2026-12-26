import { FollowupCard } from "@/components/tracking/followup-card";
import { RhythmCard } from "@/components/tracking/rhythm-card";
import { RemindersCard, type TraineeReminders } from "@/components/tracking/reminders-card";
import { UndoProvider } from "@/components/ui/undo-bar";
import type { RhythmVersion } from "@/lib/rhythm";
import { emailConfigured } from "@/server/email";
import { asUser } from "@/server/trainee";
import { measurementSchedule } from "@/server/measurement-schedule";
import { readFollowup } from "@/server/followup";

/** The questionnaire, the measurements and the reminders of one trainee. `tier` null: no active plan. */
export async function Tracking({ id, tier }: { id: string; tier: string | null }) {
  const [followup, all, { rhythm, reminders }, schedule] = await Promise.all([readFollowup(id), readFollowup(null),
    asUser(async (db) => (await db.query<{ rhythm: RhythmVersion; reminders: TraineeReminders }>("select or_private.rhythm_version($1) rhythm, or_private.trainee_reminders($1) reminders", [id])).rows[0]), measurementSchedule(id)]);
  return <UndoProvider><div className="tracking">
    <FollowupCard rel={id} value={followup} premium={tier === "premium"} active={!!tier} generalOn={all.mode === "own"} />
    {/* The date of a photo is not shown: she sees only photos that were shared with her. */}
    <RhythmCard rel={id} value={rhythm} last={Object.fromEntries(schedule.flatMap((x) => x.kind === "photos" ? [] : [[x.kind, { last: x.last, dueOn: x.dueOn, due: x.due }]]))} />
    <RemindersCard rel={id} value={reminders} mail={emailConfigured()} />
  </div></UndoProvider>;
}
