import { asUser } from "@/server/trainee";
import type { PoolClient } from "pg";
import "server-only";
import { localDate, localRangeToUtc, weekRange } from "./dates";
import { getSession } from "./session";

const toIso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : v);
const toDateStr = (v: Date | string): string => (v instanceof Date ? localDate(v) : v);

export const DEFAULT_PAGE_LIMIT = 50;
export const MAX_PAGE_LIMIT = 200;

/** Clamp pagination limits to a safe positive integer range [1, max]. */
export function clampLimit(value: number | undefined, fallback = DEFAULT_PAGE_LIMIT, max = MAX_PAGE_LIMIT): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return Math.max(1, Math.min(max, Math.floor(fallback)));
  return Math.max(1, Math.min(max, Math.floor(value)));
}

/** Clamp pagination offsets to a non-negative integer. */
export function clampOffset(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

/** Parse a `?page=` query param into a valid 1-based page integer, clamped to [1, totalPages]. */
export function parsePageParam(raw: string | number | undefined, totalPages = Number.MAX_SAFE_INTEGER): number {
  const maxPage = Number.isFinite(totalPages) && totalPages >= 1 ? Math.floor(totalPages) : 1;
  const parsed = typeof raw === "string" ? (raw.trim() === "" ? NaN : Number(raw)) : raw;
  if (typeof parsed !== "number" || !Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.min(Math.floor(parsed), maxPage);
}

export type Client = { relationshipId: string; traineeId: string; name: string; active: boolean };

const withDb = <T>(shared: PoolClient | undefined, fn: (client: PoolClient) => Promise<T>): Promise<T> =>
  shared ? fn(shared) : asUser(fn);

export type ClientFilter = "all" | "attention" | "ending" | "inactive";

/** Lightweight SQL aggregate counts for coach client roster under RLS. */
export async function coachClientCounts(sharedClient?: PoolClient): Promise<{ active: number; inactive: number; total: number }> {
  const session = await getSession();
  if (!session) return { active: 0, inactive: 0, total: 0 };
  return withDb(sharedClient, async (client) => {
    const { rows } = await client.query<{ active: number; inactive: number }>(
      `select count(*) filter (where active)::int as active,
              count(*) filter (where not active)::int as inactive
       from coach_trainees`,
    );
    const active = rows[0]?.active ?? 0;
    const inactive = rows[0]?.inactive ?? 0;
    return { active, inactive, total: active + inactive };
  });
}

/** SQL-paginated, server-filtered coach client list under runtime RLS. */
export async function coachClientPage(
  opts: { activeOnly?: boolean; filter?: ClientFilter; search?: string; limit?: number; offset?: number },
  sharedClient?: PoolClient,
): Promise<Client[]> {
  const session = await getSession();
  if (!session) return [];
  return withDb(sharedClient, async (client) => {
    const conds: string[] = [];
    const params: unknown[] = [];
    const filter = opts.filter ?? (opts.activeOnly ? "all" : undefined);
    if (filter === "inactive") {
      conds.push("not ct.active");
    } else if (opts.activeOnly || filter === "all" || filter === "attention" || filter === "ending") {
      conds.push("ct.active");
    }
    if (filter === "attention") {
      conds.push(`exists (
        select 1 from notifications n
        where n.relationship_id = ct.id
          and n.read_at is null
          and n.kind = any($${params.length + 1}::text[])
      )`);
      params.push(["pain_reported", "checkin_pain", "checkin_low_score"]);
    } else if (filter === "ending") {
      conds.push(`exists (
        select 1 from memberships m
        where m.relationship_id = ct.id
          and m.status = 'active'
          and (m.ends_on <= (current_date + interval '14 days')::date or (m.remaining_sessions is not null and m.remaining_sessions <= 2))
      )`);
    }
    const q = opts.search?.trim();
    if (q) {
      conds.push(`coalesce(p.display_name, '') ilike '%' || $${params.length + 1} || '%'`);
      params.push(q);
    }
    const where = conds.length ? `where ${conds.join(" and ")}` : "";
    const limit = clampLimit(opts.limit, 25, MAX_PAGE_LIMIT);
    const offset = clampOffset(opts.offset);
    params.push(limit, offset);
    const { rows } = await client.query<{ id: string; trainee_id: string; active: boolean; display_name: string | null }>(
      `select ct.id, ct.trainee_id, ct.active, p.display_name
       from coach_trainees ct
       left join profiles p on p.id = ct.trainee_id
       ${where}
       order by ct.created_at
       limit $${params.length - 1} offset $${params.length}`,
      params,
    );
    return rows.map((r) => ({
      relationshipId: r.id,
      traineeId: r.trainee_id,
      name: r.display_name ?? "מתאמנת",
      active: r.active,
    }));
  });
}

async function resolveRelNames(client: PoolClient, relIds: string[], preloaded?: Client[]): Promise<Map<string, Client>> {
  if (preloaded?.length) return new Map(preloaded.map((c) => [c.relationshipId, c]));
  const unique = [...new Set(relIds.filter(Boolean))];
  if (!unique.length) return new Map();
  const { rows } = await client.query<{ id: string; trainee_id: string; active: boolean; display_name: string | null }>(
    `select ct.id, ct.trainee_id, ct.active, p.display_name
     from coach_trainees ct
     left join profiles p on p.id = ct.trainee_id
     where ct.id = any($1::uuid[])`,
    [unique],
  );
  return new Map(rows.map((r) => [r.id, { relationshipId: r.id, traineeId: r.trainee_id, name: r.display_name ?? "מתאמנת", active: r.active }]));
}

export async function coachClients(
  sharedClient?: PoolClient,
  opts?: { limit?: number; offset?: number },
): Promise<Client[]> {
  const session = await getSession();
  if (!session) return [];
  const limit = clampLimit(opts?.limit, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT);
  const offset = clampOffset(opts?.offset);
  return withDb(sharedClient, async (client) => {
    const { rows: rels } = await client.query<{ id: string; trainee_id: string; active: boolean }>(
      "select id, trainee_id, active from coach_trainees order by created_at limit $1 offset $2",
      [limit, offset],
    );
    const ids = rels.map((r) => r.trainee_id);
    const profiles = ids.length
      ? (await client.query<{ id: string; display_name: string | null }>(
          "select id, display_name from profiles where id = any($1::uuid[])",
          [ids],
        )).rows
      : [];
    const name = new Map(profiles.map((p) => [p.id, p.display_name ?? "מתאמנת"]));
    return rels.map((r) => ({ relationshipId: r.id, traineeId: r.trainee_id, name: name.get(r.trainee_id) ?? "מתאמנת", active: r.active }));
  });
}

/** Single-row coach client lookup by coach user id and relationship id (under runtime RLS). */
export async function coachClientById(
  coachId: string,
  clientId: string,
  sharedClient?: PoolClient,
): Promise<Client | null> {
  const session = await getSession();
  if (!session || !coachId || !clientId) return null;
  if (session.userId !== coachId) return null;
  return withDb(sharedClient, async (client) => {
    const { rows } = await client.query<{ id: string; trainee_id: string; active: boolean; display_name: string | null }>(
      `select ct.id, ct.trainee_id, ct.active, p.display_name
       from coach_trainees ct
       left join profiles p on p.id = ct.trainee_id
       where ct.coach_id = $1 and ct.id = $2
       limit 1`,
      [coachId, clientId],
    );
    const row = rows[0];
    if (!row) return null;
    return { relationshipId: row.id, traineeId: row.trainee_id, name: row.display_name ?? "מתאמנת", active: row.active };
  });
}

export type QueueItem = { key: string; kind: "pain" | "checkin_low" | "checkin_overdue" | "membership_ending" | "health_expired" | "health_clearance" | "new_signup"; urgent: boolean;
  relationshipId: string; who: string; what: string; when?: string; href: string; action: string; notificationIds: string[] };

/** SUX05: prioritized, de-duplicated attention queue; urgent pain reports first, never hidden. */
export async function attentionQueue(clients?: Client[], sharedClient?: PoolClient): Promise<QueueItem[]> {
  const session = await getSession();
  if (!session) return [];
  return withDb(sharedClient, async (client) => {
    const { rows: notes } = await client.query<{ id: string; relationship_id: string; kind: string; urgency: string; dedupe_key: string; created_at: Date | string }>(
      "select id, relationship_id, kind, urgency, dedupe_key, created_at from notifications where read_at is null and kind = any($1::text[]) order by created_at desc limit 200",
      [["pain_reported", "checkin_pain", "checkin_low_score", "checkin_overdue", "self_signup_ready"]],
    );
    const byRel = await resolveRelNames(client, notes.map((n) => n.relationship_id), clients);
    const items: QueueItem[] = [];
    const painIds = notes.filter((n) => n.kind === "pain_reported").map((n) => n.dedupe_key.split(":")[1]).filter(Boolean);
    const pains = painIds.length
      ? (await client.query<{ id: string; notes: string | null; created_at: Date | string; relationship_id: string }>(
          "select id, notes, created_at, relationship_id from pain_reports where id = any($1::uuid[])",
          [painIds],
        )).rows
      : [];
    const seen = new Set<string>();
    for (const n of notes) {
      const c = byRel.get(n.relationship_id); if (!c) continue;
      const dedupe = `${n.kind}:${n.relationship_id}`;
      if (n.kind !== "pain_reported" && seen.has(dedupe)) { items.find((i) => i.key === dedupe)?.notificationIds.push(n.id); continue; }
      seen.add(dedupe);
      const when = toIso(n.created_at);
      if (n.kind === "pain_reported") {
        const p = pains.find((x) => x.id === n.dedupe_key.split(":")[1]);
        items.push({ key: `pain:${n.id}`, kind: "pain", urgent: true, relationshipId: c.relationshipId, who: c.name, what: `דיווח כאב: ${p?.notes ?? "פרטים בדיווח"}`, when, href: `/coach/clients/${c.relationshipId}?pain=${p?.id ?? ""}#pain-${p?.id ?? ""}`, action: "לצפייה בדיווח", notificationIds: [n.id] });
      } else if (n.kind === "checkin_pain") {
        items.push({key:dedupe,kind:"pain",urgent:true,relationshipId:c.relationshipId,who:c.name,what:"דיווח כאב או פציעה בשאלון",when,href:`/coach/clients/${c.relationshipId}?tab=tracking`,action:"לשאלון",notificationIds:[n.id]});
      } else if (n.kind === "checkin_low_score") {
        items.push({ key: dedupe, kind: "checkin_low", urgent: false, relationshipId: c.relationshipId, who: c.name, what: "ציון 1–2 בשאלון המעקב", when, href: `/coach/clients/${c.relationshipId}?tab=tracking`, action: "לשאלון", notificationIds: [n.id] });
      } else if (n.kind === "self_signup_ready") {
        items.push({ key: dedupe, kind: "new_signup", urgent: false, relationshipId: c.relationshipId, who: c.name, what: "נרשמה בעצמה והשלימה את שאלון ההיכרות · ממתינה לבחירת מסלול", when, href: `/coach/clients/${c.relationshipId}?tab=membership`, action: "לבחירת מסלול", notificationIds: [n.id] });
      } else {
        items.push({ key: dedupe, kind: "checkin_overdue", urgent: false, relationshipId: c.relationshipId, who: c.name, what: "שאלון המעקב לא מולא במועד", when, href: `/coach/messages/${c.relationshipId}`, action: "לשליחת הודעה", notificationIds: [n.id] });
      }
    }
    const soon = new Date(); soon.setDate(soon.getDate() + 14);
    const { rows: ending } = await client.query<{ relationship_id: string; ends_on: Date | string; remaining_sessions: number | null; tier: string }>(
      "select relationship_id, ends_on, remaining_sessions, tier from memberships where status = $1 and ends_on <= $2 order by ends_on asc limit $3",
      ["active", localDate(soon), MAX_PAGE_LIMIT],
    );
    for (const m of ending) {
      const c = byRel.get(m.relationship_id); if (!c) continue;
      items.push({ key: `membership:${m.relationship_id}`, kind: "membership_ending", urgent: false, relationshipId: c.relationshipId, who: c.name,
        what: `המסגרת מסתיימת ב-${toDateStr(m.ends_on).split("-").reverse().join(".")}${m.remaining_sessions !== null ? ` · נותרו ${m.remaining_sessions} אימונים` : ""}`, href: `/coach/clients/${c.relationshipId}?tab=membership`, action: "למסגרת", notificationIds: [] });
    }
    // Health declarations and clearances are trainee-only by backend policy (RLS + health_status_v1 checks
    // is_relationship_trainee; clearance review is service_role only). The coach queue therefore shows no
    // health items; the earlier call here always failed with relationship_unavailable and was silently ignored.
    const rank = { pain: 0, health_clearance: 1, checkin_low: 2, health_expired: 3, membership_ending: 4, new_signup: 5, checkin_overdue: 6 };
    return items.sort((a, b) => rank[a.kind] - rank[b.kind]);
  });
}

export async function todayAgenda(clients?: Client[], sharedClient?: PoolClient) {
  const session = await getSession();
  if (!session) return [] as { id: string; at: string; title: string; kind: "individual" | "group"; state: string; href: string }[];
  return withDb(sharedClient, async (client) => {
    const w = weekRange();
    const r = localRangeToUtc(w.today, w.today);
    const { rows: cal } = await client.query<{ id: string; relationship_id: string; scheduled_at: Date | string; state: string; workout_key: string | null }>(
      "select id, relationship_id, scheduled_at, state, workout_key from calendar_workouts where scheduled_at >= $1 and scheduled_at < $2 and state <> $3 order by scheduled_at limit $4",
      [r.from, r.to, "cancelled", MAX_PAGE_LIMIT],
    );
    const byRelMap = await resolveRelNames(client, cal.map((c) => c.relationship_id), clients);
    const byRel = new Map([...byRelMap.entries()].map(([k, v]) => [k, v.name]));
    const { rows: groups } = await client.query<{ id: string; label: string; scheduled_at: Date | string; state: string }>(
      "select id, label, scheduled_at, state from group_sessions where scheduled_at >= $1 and scheduled_at < $2 and state = $3 order by scheduled_at limit $4",
      [r.from, r.to, "planned", MAX_PAGE_LIMIT],
    );
    const ev = [
      ...cal.filter((c) => localDate(c.scheduled_at) === w.today).map((c) => ({ id: c.id, at: toIso(c.scheduled_at), title: byRel.get(c.relationship_id) ?? "מתאמנת", kind: "individual" as const, state: c.state, href: `/coach/clients/${c.relationship_id}?tab=training` })),
      ...groups.filter((g) => localDate(g.scheduled_at) === w.today).map((g) => ({ id: g.id, at: toIso(g.scheduled_at), title: g.label, kind: "group" as const, state: g.state, href: `/coach/calendar?group=${g.id}` })),
    ];
    return ev.sort((a, b) => a.at.localeCompare(b.at));
  });
}

export async function weekSnapshot(clients?: Client[], sharedClient?: PoolClient, activeCount?: number) {
  const session = await getSession();
  const w = weekRange();
  if (!session) {
    return {
      planned: 0,
      completed: 0,
      partial: 0,
      active: 0,
      checkinsOpen: 0,
      days: w.days.map((date) => ({ date, planned: 0, completed: 0, partial: 0, isToday: date === w.today, isPast: date < w.today })),
    };
  }
  return withDb(sharedClient, async (client) => {
    const r = localRangeToUtc(w.start, w.end);
    const { rows: calAgg } = await client.query<{ day: string; state: string; cnt: number }>(
      `select to_char(scheduled_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD') as day, state, count(*)::int as cnt
       from calendar_workouts
       where scheduled_at >= $1 and scheduled_at < $2 and state <> 'cancelled'
       group by 1, 2`,
      [r.from, r.to],
    );
    const { rows: countRows } = await client.query<{ count: string }>(
      "select count(*) from checkins where status <> $1",
      ["submitted"],
    );
    const checkinsOpen = Number(countRows[0]?.count ?? 0);
    const byDay = new Map<string, { planned: number; completed: number; partial: number }>();
    let planned = 0, completed = 0, partial = 0;
    for (const row of calAgg) {
      if (!w.days.includes(row.day)) continue;
      const cur = byDay.get(row.day) ?? { planned: 0, completed: 0, partial: 0 };
      cur.planned += row.cnt;
      planned += row.cnt;
      if (row.state === "completed") { cur.completed += row.cnt; completed += row.cnt; }
      else if (row.state === "partial") { cur.partial += row.cnt; partial += row.cnt; }
      byDay.set(row.day, cur);
    }
    const days = w.days.map((date) => {
      const cur = byDay.get(date) ?? { planned: 0, completed: 0, partial: 0 };
      return { date, planned: cur.planned, completed: cur.completed, partial: cur.partial, isToday: date === w.today, isPast: date < w.today };
    });
    const active = activeCount ?? (clients ? clients.filter((c) => c.active).length : Number((await client.query<{ count: string }>("select count(*) from coach_trainees where active")).rows[0]?.count ?? 0));
    return { planned, completed, partial, active, checkinsOpen, days };
  });
}
