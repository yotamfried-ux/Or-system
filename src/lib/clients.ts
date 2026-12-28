import { asUser } from "@/server/trainee";
import { keptBy, type Kept } from "@/server/coach-progress";
import type { PoolClient } from "pg";
import "server-only";
import type { Client } from "./coach";
import { addDaysIso, localDate, localRangeToUtc, weekRange } from "./dates";
import { getSession } from "./session";

const toIso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : v);
const toDateStr = (v: Date | string): string => (v instanceof Date ? localDate(v) : v);

export type ClientRow = Client & {
  tier: string | null; endsOn: string | null; remaining: number | null; membershipStatus: string | null;
  weekPlanned: number; weekDone: number; lastWorkoutAt: string | null;
  /** Sunday-first local days of this week; counts exclude cancelled workouts. */
  weekDays: { date: string; planned: number; done: number; partial: number; past: boolean; today: boolean }[];
  /** Workouts of the last four weeks whose day has come, and how many of them were done. */
  adherence: Kept;
  next: { at: string; hasTime: boolean } | null;
  /** An open report of pain. */
  pain: boolean;
  /** Next follow-up (check-in) date from the trainee's own schedule, or the plan-tier default (e.g. weekly). */
  nextFollowUp: { date: string; cadence: "weekly" | "fortnightly" | "monthly"; overdue: boolean } | null;
};

import { followUpCadence, nextOccurrence } from "./cadence";
export { followUpCadence, nextOccurrence };

/** Relationship, membership and this week's plan of the given trainees, under RLS. */
export async function clientRows(clients: Client[], sharedClient?: PoolClient): Promise<ClientRow[]> {
  const session = await getSession();
  if (!session) return [];
  const run = async (client: PoolClient): Promise<ClientRow[]> => {
    const rels = clients.map((c) => c.relationshipId);
    if (!rels.length) return [];
    const w = weekRange(); const r = localRangeToUtc(w.start, w.end);
    const day = localRangeToUtc(w.today, addDaysIso(w.today, 1));
    const [members, cal, last, notes, checkins, { rows: sched }, kept, coming] = await Promise.all([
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
      client.query<{ relationship_id: string }>(
        "select distinct relationship_id from notifications where read_at is null and kind = any($1::text[]) and relationship_id = any($2::uuid[])",
        [["pain_reported", "checkin_pain"], rels],
      ),
      client.query<{ relationship_id: string; status: string; scheduled_date: Date | string }>(
        "select distinct on (relationship_id) relationship_id, status, scheduled_date from checkins where relationship_id = any($1::uuid[]) and status <> 'submitted' order by relationship_id,scheduled_date",
        [rels],
      ),
      client.query<{ relationship_id: string | null; tier: string | null; cadence: string; anchor_date: Date | string; enabled: boolean }>(
        "select relationship_id, tier, cadence, anchor_date, enabled from checkin_schedules where (relationship_id is null or relationship_id=any($1::uuid[]))",[rels],
      ),
      keptBy(client, rels),
      client.query<{ relationship_id: string; scheduled_at: Date | string; has_time: boolean }>(`select distinct on (relationship_id) relationship_id, scheduled_at, has_time
        from calendar_workouts where relationship_id = any($1::uuid[]) and state='planned' and (scheduled_at > now() or (not has_time and scheduled_at >= $2)) order by relationship_id, scheduled_at`, [rels, day.from]),
    ]);
    const nextBy = new Map(coming.rows.map((x) => [x.relationship_id, x]));
    const mByRel = new Map(members.rows.map((x) => [x.relationship_id, x]));
    const lastByRel = new Map(last.rows.map((x) => [x.relationship_id, x]));
    const daySet = new Set(w.days);
    const calByRel = new Map<string, { date: string; state: string }[]>();
    for (const row of cal.rows) {
      if (row.state === "cancelled") continue;
      const date = localDate(row.scheduled_at);
      if (!daySet.has(date)) continue;
      const list = calByRel.get(row.relationship_id);
      if (list) list.push({ date, state: row.state });
      else calByRel.set(row.relationship_id, [{ date, state: row.state }]);
    }
    const pains = new Set(notes.rows.map((x) => x.relationship_id));
    const checkinsByRel = new Map<string, { status: string; dateStr: string }[]>();
    for (const row of checkins.rows) {
      const entry = { status: row.status, dateStr: toDateStr(row.scheduled_date) };
      const list = checkinsByRel.get(row.relationship_id);
      if (list) list.push(entry);
      else checkinsByRel.set(row.relationship_id, [entry]);
    }
    const schedByRel = new Map<string, (typeof sched)[number]>();
    const schedByTier = new Map<string, (typeof sched)[number]>();
    for (const row of sched) {
      if (row.relationship_id) schedByRel.set(row.relationship_id, row);
      else if (row.tier) schedByTier.set(row.tier, row);
    }
    return clients.map((cl) => {
      const mem = mByRel.get(cl.relationshipId);
      const memEndsOn = mem ? toDateStr(mem.ends_on) : null;
      const week = calByRel.get(cl.relationshipId) ?? [];
      const relCheckins = checkinsByRel.get(cl.relationshipId);
      const sc = schedByRel.get(cl.relationshipId) ?? (mem ? schedByTier.get(mem.tier) : undefined);
      let open: { status: string; dateStr: string } | undefined;
      if (relCheckins) {
        for (const ci of relCheckins) {
          if (!open || ci.dateStr.localeCompare(open.dateStr) < 0) open = ci;
        }
      }
      const openDate = open ? open.dateStr : null;
      const nextFollowUp: ClientRow["nextFollowUp"] = !sc?.enabled ? null : open && openDate
        ? { date: openDate, cadence: sc.cadence as "weekly", overdue: open.status === "overdue" || openDate < w.today }
        : { date: nextOccurrence(toDateStr(sc.anchor_date), sc.cadence as "weekly", w.today), cadence: sc.cadence as "weekly", overdue: false };
      const lastRow = lastByRel.get(cl.relationshipId);
      return {
        ...cl, tier: mem?.tier ?? null, endsOn: memEndsOn, remaining: mem?.remaining_sessions ?? null, membershipStatus: mem?.status ?? null,
        weekPlanned: week.length, weekDone: week.filter((x) => x.state === "completed").length,
        weekDays: w.days.map((date) => { const d = week.filter((x) => x.date === date); return { date, planned: d.length, done: d.filter((x) => x.state === "completed").length, partial: d.filter((x) => x.state === "partial").length, past: date < w.today, today: date === w.today }; }),
        lastWorkoutAt: lastRow ? toIso(lastRow.finished_at) : null, pain: pains.has(cl.relationshipId), nextFollowUp,
        adherence: kept.get(cl.relationshipId) ?? { done: 0, due: 0 },
        next: nextBy.has(cl.relationshipId) ? { at: toIso(nextBy.get(cl.relationshipId)!.scheduled_at), hasTime: nextBy.get(cl.relationshipId)!.has_time } : null,
      };
    });
  };
  return sharedClient ? run(sharedClient) : asUser(run);
}

export { tierLabel } from "./price";
