import { FollowupCard } from "@/components/tracking/followup-card";
import { RhythmCard } from "@/components/tracking/rhythm-card";
import { UndoProvider } from "@/components/ui/undo-bar";
import type { RhythmVersion } from "@/lib/rhythm";
import { asUser } from "@/server/trainee";
import { measurementSchedule } from "@/server/measurement-schedule";
import { readFollowup } from "@/server/followup";

/** The questionnaire and the measurements of one trainee. `tier` null: no active plan. */
export async function Tracking({ id, tier }: { id: string; tier: string | null }) {
  const [followup, all, rhythm, schedule] = await Promise.all([readFollowup(id), readFollowup(null),
    asUser(async (db) => (await db.query<{ v: RhythmVersion }>("select or_private.rhythm_version($1) v", [id])).rows[0].v), measurementSchedule(id)]);
  return <UndoProvider><div className="tracking">
    <FollowupCard rel={id} value={followup} premium={tier === "premium"} active={!!tier} generalOn={all.mode === "own"} />
    {/* The date of a photo is not shown: she sees only photos that were shared with her. */}
    <RhythmCard rel={id} value={rhythm} last={Object.fromEntries(schedule.flatMap((x) => x.kind === "photos" ? [] : [[x.kind, { last: x.last, dueOn: x.dueOn, due: x.due }]]))} />
  </div></UndoProvider>;
}
