import { asUser } from "@/server/trainee";
import "server-only";
import { coachClients, type Client } from "./coach";
import { localDate, localRangeToUtc, weekRange } from "./dates";
import { getSession } from "./session";

const toIso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : v);
const toDateStr = (v: Date | string): string => (v instanceof Date ? localDate(v) : v);

export type ClientRow = Client & {
  tier: string | null; endsOn: string | null; remaining: number | null; membershipStatus: string | null;
  weekPlanned: number; weekDone: number; lastWorkoutAt: string | null;
  /** Sunday-first local days of this week; counts exclude cancelled workouts. */
  weekDays: { date: string; planned: number; done: number; partial: number; past: boolean; today: boolean }[];
  signals: { key: "pain" | "checkin_low" | "checkin_due" | "ending" | "health" | "none"; label: string }[];
  /** Next follow-up (check-in) date from the trainee's own schedule, or the plan-tier default (e.g. weekly). */
  nextFollowUp: { date: string; cadence: "weekly" | "fortnightly" | "monthly"; overdue: boolean } | null;
};

import { cadenceLabel, followUpCadence, nextOccurrence } from "./cadence";
export { followUpCadence, nextOccurrence };

/** One canonical list (SUX03): relationship + membership + this week's plan + open signals, all under RLS. */
export async function clientRows(preloaded?: Client[]): Promise<ClientRow[]> {
  const session = await getSession();
  if (!session) return [];
  const clients = preloaded ?? await coachClients();
  const rels = clients.map((c) => c.relationshipId);
  if (!rels.length) return [];
  const w = weekRange(); const r = localRangeToUtc(w.start, w.end);
  return asUser(async (client) => {
    const [members, cal, last, notes, checkins] = await Promise.all([
      client.query<{ relationship_id: string; tier: string; ends_on: Date | string; remaining_sessions: number | null; status: string }>(
        "select relationship_id, tier, ends_on, remaining_sessions, status from memberships where relationship_id = any($1::uuid[]) and status = 'active'",
        [rels],
      ),
      client.query<{ relationship_id: string; scheduled_at: Date | string; state: string }>(
        "select relationship_id, scheduled_at, state from calendar_workouts where relationship_id = any($1::uuid[]) and scheduled_at >= $2 and scheduled_at < $3",
        [rels, r.from, r.to],
      ),
      client.query<{ relationship_id: string; finished_at: Date | string }>(
        "select distinct on (relationship_id) relationship_id, finished_at from workout_sessions where relationship_id = any($1::uuid[]) and finished_at is not null order by relationship_id, finished_at desc",
        [rels],
      ),
      client.query<{ relationship_id: string; kind: string }>(
        "select relationship_id, kind from notifications where read_at is null and kind = any($1::text[])",
        [["pain_reported", "checkin_pain", "checkin_low_score"]],
      ),
      client.query<{ relationship_id: string; status: string; scheduled_date: Date | string }>(
        "select relationship_id, status, scheduled_date from checkins where relationship_id = any($1::uuid[]) and status <> 'submitted'",
        [rels],
      ),
    ]);
    const { rows: sched } = await client.query<{ relationship_id: string | null; tier: string | null; cadence: string; anchor_date: Date | string; enabled: boolean }>(
      "select relationship_id, tier, cadence, anchor_date, enabled from checkin_schedules where enabled = true",
    );
    const m = members.rows, c = cal.rows, l = last.rows, n = notes.rows, k = checkins.rows;
    const soon = new Date(); soon.setDate(soon.getDate() + 14); const soonIso = localDate(soon);
    return clients.map((cl) => {
      const mem = m.find((x) => x.relationship_id === cl.relationshipId);
      const memEndsOn = mem ? toDateStr(mem.ends_on) : null;
      const week = c.filter((x) => x.relationship_id === cl.relationshipId && w.days.includes(localDate(x.scheduled_at)) && x.state !== "cancelled");
      const signals: ClientRow["signals"] = [];
      if (n.some((x) => x.relationship_id === cl.relationshipId && (x.kind === "pain_reported" || x.kind === "checkin_pain"))) signals.push({ key: "pain", label: "דיווח כאב" });
      if (n.some((x) => x.relationship_id === cl.relationshipId && x.kind === "checkin_low_score")) signals.push({ key: "checkin_low", label: "ציון נמוך בשאלון" });
      if (k.some((x) => x.relationship_id === cl.relationshipId)) signals.push({ key: "checkin_due", label: "שאלון פתוח" });
      if (memEndsOn && memEndsOn <= soonIso) signals.push({ key: "ending", label: "מסגרת מסתיימת" });
      const sc = sched.find((x) => x.relationship_id === cl.relationshipId) ?? (mem ? sched.find((x) => !x.relationship_id && x.tier === mem.tier) : undefined);
      const open = k.filter((x) => x.relationship_id === cl.relationshipId).sort((a, b) => toDateStr(a.scheduled_date).localeCompare(toDateStr(b.scheduled_date)))[0];
      const openDate = open ? toDateStr(open.scheduled_date) : null;
      const nextFollowUp: ClientRow["nextFollowUp"] = !sc ? null : open && openDate
        ? { date: openDate, cadence: sc.cadence as "weekly", overdue: open.status === "overdue" || openDate < w.today }
        : { date: nextOccurrence(toDateStr(sc.anchor_date), sc.cadence as "weekly", w.today), cadence: sc.cadence as "weekly", overdue: false };
      const lastRow = l.find((x) => x.relationship_id === cl.relationshipId);
      return {
        ...cl, tier: mem?.tier ?? null, endsOn: memEndsOn, remaining: mem?.remaining_sessions ?? null, membershipStatus: mem?.status ?? null,
        weekPlanned: week.length, weekDone: week.filter((x) => x.state === "completed").length,
        weekDays: w.days.map((date) => { const d = week.filter((x) => localDate(x.scheduled_at) === date); return { date, planned: d.length, done: d.filter((x) => x.state === "completed").length, partial: d.filter((x) => x.state === "partial").length, past: date < w.today, today: date === w.today }; }),
        lastWorkoutAt: lastRow ? toIso(lastRow.finished_at) : null, signals, nextFollowUp,
      };
    });
  });
}

export const tierLabel: Record<string, string> = { basic: "ליווי Basic", premium: "ליווי Premium", personal: "אימונים אישיים", group: "קבוצתי" };
