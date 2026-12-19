import { asUser } from "@/server/trainee";
import type { PoolClient } from "pg";
import "server-only";
import { clampLimit, clampOffset, coachClientPage, coachClients, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT, type Client, type ClientFilter } from "./coach";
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
/** Lightweight SQL aggregate filter counts for /coach/clients under runtime RLS. */
export async function clientFilterCounts(search?: string, sharedClient?: PoolClient): Promise<Record<ClientFilter, number>> {
  const session = await getSession();
  if (!session) return { all: 0, attention: 0, ending: 0, inactive: 0 };
  const run = async (client: PoolClient): Promise<Record<ClientFilter, number>> => {
    const q = search?.trim();
    const params: unknown[] = [["pain_reported", "checkin_pain", "checkin_low_score"]];
    const searchJoin = q ? "left join profiles p on p.id = ct.trainee_id" : "";
    const searchWhere = q ? "where coalesce(p.display_name, '') ilike '%' || $2 || '%'" : "";
    if (q) params.push(q);
    const { rows } = await client.query<{ all_cnt: number; att_cnt: number; end_cnt: number; inact_cnt: number }>(
      `select
         count(*) filter (where ct.active)::int as all_cnt,
         count(*) filter (where ct.active and exists (
           select 1 from notifications n
           where n.relationship_id = ct.id and n.read_at is null and n.kind = any($1::text[])
         ))::int as att_cnt,
         count(*) filter (where ct.active and exists (
           select 1 from memberships m
           where m.relationship_id = ct.id and m.status = 'active'
             and (m.ends_on <= (current_date + interval '14 days')::date or (m.remaining_sessions is not null and m.remaining_sessions <= 2))
         ))::int as end_cnt,
         count(*) filter (where not ct.active)::int as inact_cnt
       from coach_trainees ct
       ${searchJoin}
       ${searchWhere}`,
      params,
    );
    const r = rows[0];
    return { all: r?.all_cnt ?? 0, attention: r?.att_cnt ?? 0, ending: r?.end_cnt ?? 0, inactive: r?.inact_cnt ?? 0 };
  };
  return sharedClient ? run(sharedClient) : asUser(run);
}

/** SQL-paginated, server-filtered clientRows under runtime RLS. */
export async function clientPageRows(
  opts: { filter: ClientFilter; search?: string; limit: number; offset: number },
  sharedClient?: PoolClient,
): Promise<ClientRow[]> {
  const session = await getSession();
  if (!session) return [];
  const run = async (client: PoolClient): Promise<ClientRow[]> => {
    const pageClients = await coachClientPage(
      { ...opts, limit: clampLimit(opts.limit, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT), offset: clampOffset(opts.offset) },
      client,
    );
    return clientRows(pageClients, client);
  };
  return sharedClient ? run(sharedClient) : asUser(run);
}

export async function clientRows(preloaded?: Client[], sharedClient?: PoolClient): Promise<ClientRow[]> {
  const session = await getSession();
  if (!session) return [];
  const run = async (client: PoolClient): Promise<ClientRow[]> => {
    const clients = preloaded ?? await coachClients(client);
    const rels = clients.map((c) => c.relationshipId);
    if (!rels.length) return [];
    const w = weekRange(); const r = localRangeToUtc(w.start, w.end);
    const members = await client.query<{ relationship_id: string; tier: string; ends_on: Date | string; remaining_sessions: number | null; status: string }>(
      "select relationship_id, tier, ends_on, remaining_sessions, status from memberships where relationship_id = any($1::uuid[]) and status = 'active'",
      [rels],
    );
    const cal = await client.query<{ relationship_id: string; scheduled_at: Date | string; state: string }>(
      "select relationship_id, scheduled_at, state from calendar_workouts where relationship_id = any($1::uuid[]) and scheduled_at >= $2 and scheduled_at < $3",
      [rels, r.from, r.to],
    );
    const last = await client.query<{ relationship_id: string; finished_at: Date | string }>(
      "select distinct on (relationship_id) relationship_id, finished_at from workout_sessions where relationship_id = any($1::uuid[]) and finished_at is not null order by relationship_id, finished_at desc",
      [rels],
    );
    const notes = await client.query<{ relationship_id: string; kind: string }>(
      "select relationship_id, kind from notifications where relationship_id = any($2::uuid[]) and read_at is null and kind = any($1::text[])",
      [["pain_reported", "checkin_pain", "checkin_low_score"], rels],
    );
    const checkins = await client.query<{ relationship_id: string; status: string; scheduled_date: Date | string }>(
      "select relationship_id, status, scheduled_date from checkins where relationship_id = any($1::uuid[]) and status <> 'submitted'",
      [rels],
    );
    const { rows: sched } = await client.query<{ relationship_id: string | null; tier: string | null; cadence: string; anchor_date: Date | string; enabled: boolean }>(
      "select relationship_id, tier, cadence, anchor_date, enabled from checkin_schedules where enabled = true and (relationship_id = any($1::uuid[]) or relationship_id is null)",
      [rels],
    );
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
    const notesByRel = new Map<string, Set<string>>();
    for (const row of notes.rows) {
      let set = notesByRel.get(row.relationship_id);
      if (!set) { set = new Set(); notesByRel.set(row.relationship_id, set); }
      set.add(row.kind);
    }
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
    const soon = new Date(); soon.setDate(soon.getDate() + 14); const soonIso = localDate(soon);
    return clients.map((cl) => {
      const mem = mByRel.get(cl.relationshipId);
      const memEndsOn = mem ? toDateStr(mem.ends_on) : null;
      const week = calByRel.get(cl.relationshipId) ?? [];
      const relNotes = notesByRel.get(cl.relationshipId);
      const relCheckins = checkinsByRel.get(cl.relationshipId);
      const signals: ClientRow["signals"] = [];
      if (relNotes && (relNotes.has("pain_reported") || relNotes.has("checkin_pain"))) signals.push({ key: "pain", label: "דיווח כאב" });
      if (relNotes && relNotes.has("checkin_low_score")) signals.push({ key: "checkin_low", label: "ציון נמוך בשאלון" });
      if (relCheckins?.length) signals.push({ key: "checkin_due", label: "שאלון פתוח" });
      if (memEndsOn && memEndsOn <= soonIso) signals.push({ key: "ending", label: "מסגרת מסתיימת" });
      const sc = schedByRel.get(cl.relationshipId) ?? (mem ? schedByTier.get(mem.tier) : undefined);
      let open: { status: string; dateStr: string } | undefined;
      if (relCheckins) {
        for (const ci of relCheckins) {
          if (!open || ci.dateStr.localeCompare(open.dateStr) < 0) open = ci;
        }
      }
      const openDate = open ? open.dateStr : null;
      const nextFollowUp: ClientRow["nextFollowUp"] = !sc ? null : open && openDate
        ? { date: openDate, cadence: sc.cadence as "weekly", overdue: open.status === "overdue" || openDate < w.today }
        : { date: nextOccurrence(toDateStr(sc.anchor_date), sc.cadence as "weekly", w.today), cadence: sc.cadence as "weekly", overdue: false };
      const lastRow = lastByRel.get(cl.relationshipId);
      return {
        ...cl, tier: mem?.tier ?? null, endsOn: memEndsOn, remaining: mem?.remaining_sessions ?? null, membershipStatus: mem?.status ?? null,
        weekPlanned: week.length, weekDone: week.filter((x) => x.state === "completed").length,
        weekDays: w.days.map((date) => { const d = week.filter((x) => x.date === date); return { date, planned: d.length, done: d.filter((x) => x.state === "completed").length, partial: d.filter((x) => x.state === "partial").length, past: date < w.today, today: date === w.today }; }),
        lastWorkoutAt: lastRow ? toIso(lastRow.finished_at) : null, signals, nextFollowUp,
      };
    });
  };
  return sharedClient ? run(sharedClient) : asUser(run);
}

export const tierLabel: Record<string, string> = { basic: "ליווי Basic", premium: "ליווי Premium", personal: "אימונים אישיים", group: "קבוצתי" };
