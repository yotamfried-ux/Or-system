import type { PoolClient } from "pg";
import { FollowupCard } from "@/components/tracking/followup-card";
import { RhythmCard } from "@/components/tracking/rhythm-card";
import { UndoProvider } from "@/components/ui/undo-bar";
import { rhythmText, type RhythmVersion } from "@/lib/rhythm";
import { asUser } from "@/server/trainee";
import { readFollowup } from "@/server/followup";

const rhythm = async (db: PoolClient) => (await db.query<{ v: RhythmVersion }>("select or_private.rhythm_version(null) v")).rows[0].v;

/** One line for the list of settings. */
export async function trackingNow(db: PoolClient): Promise<string> {
  const { rows } = await db.query<{ cadence: string }>("select cadence from public.checkin_schedules where coach_id=auth.uid() and tier='basic' and enabled");
  return `${rows[0] ? `שאלון ${rows[0].cadence === "monthly" ? "פעם בחודש" : "פעם בשבועיים"}` : "בלי שאלון קבוע"}, שקילה ${rhythmText((await rhythm(db)).own.weight!)}`;
}

export async function TrackingSection() {
  const [followup, measures] = await Promise.all([readFollowup(null), asUser(rhythm)]);
  return <UndoProvider><div className="stack" style={{ gap: 20 }}><FollowupCard value={followup} /><RhythmCard value={measures} /></div></UndoProvider>;
}
