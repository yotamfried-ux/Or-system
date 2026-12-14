import { asUser } from "@/server/trainee";
import type { PoolClient } from "pg";
import "server-only";
import { localDate, localRangeToUtc, weekRange } from "./dates";
import { getSession } from "./session";

const toIso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : v);
const toDateStr = (v: Date | string): string => (v instanceof Date ? localDate(v) : v);

export type Client = { relationshipId: string; traineeId: string; name: string; active: boolean };

const withDb = <T>(shared: PoolClient | undefined, fn: (client: PoolClient) => Promise<T>): Promise<T> =>
  shared ? fn(shared) : asUser(fn);

export async function coachClients(sharedClient?: PoolClient): Promise<Client[]> {
  const session = await getSession();
  if (!session) return [];
  return withDb(sharedClient, async (client) => {
    const { rows: rels } = await client.query<{ id: string; trainee_id: string; active: boolean }>(
      "select id, trainee_id, active from coach_trainees order by created_at",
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

export type QueueItem = { key: string; kind: "pain" | "checkin_low" | "checkin_overdue" | "membership_ending" | "health_expired" | "health_clearance" | "new_signup"; urgent: boolean;
  relationshipId: string; who: string; what: string; when?: string; href: string; action: string; notificationIds: string[] };

/** SUX05: prioritized, de-duplicated attention queue; urgent pain reports first, never hidden. */
export async function attentionQueue(clients: Client[], sharedClient?: PoolClient): Promise<QueueItem[]> {
  const session = await getSession();
  if (!session) return [];
  return withDb(sharedClient, async (client) => {
    const byRel = new Map(clients.map((c) => [c.relationshipId, c]));
    const { rows: notes } = await client.query<{ id: string; relationship_id: string; kind: string; urgency: string; dedupe_key: string; created_at: Date | string }>(
      "select id, relationship_id, kind, urgency, dedupe_key, created_at from notifications where read_at is null and kind = any($1::text[]) order by created_at desc limit 200",
      [["pain_reported", "checkin_pain", "checkin_low_score", "checkin_overdue", "self_signup_ready"]],
    );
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
      "select relationship_id, ends_on, remaining_sessions, tier from memberships where status = $1 and ends_on <= $2",
      ["active", localDate(soon)],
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

export async function todayAgenda(clients: Client[], sharedClient?: PoolClient) {
  const session = await getSession();
  if (!session) return [] as { id: string; at: string; title: string; kind: "individual" | "group"; state: string; href: string }[];
  return withDb(sharedClient, async (client) => {
    const w = weekRange();
    const r = localRangeToUtc(w.today, w.today);
    const byRel = new Map(clients.map((c) => [c.relationshipId, c.name]));
    const { rows: cal } = await client.query<{ id: string; relationship_id: string; scheduled_at: Date | string; state: string; workout_key: string | null }>(
      "select id, relationship_id, scheduled_at, state, workout_key from calendar_workouts where scheduled_at >= $1 and scheduled_at < $2 and state <> $3 order by scheduled_at",
      [r.from, r.to, "cancelled"],
    );
    const { rows: groups } = await client.query<{ id: string; label: string; scheduled_at: Date | string; state: string }>(
      "select id, label, scheduled_at, state from group_sessions where scheduled_at >= $1 and scheduled_at < $2 and state = $3 order by scheduled_at",
      [r.from, r.to, "planned"],
    );
    const ev = [
      ...cal.filter((c) => localDate(c.scheduled_at) === w.today).map((c) => ({ id: c.id, at: toIso(c.scheduled_at), title: byRel.get(c.relationship_id) ?? "מתאמנת", kind: "individual" as const, state: c.state, href: `/coach/clients/${c.relationship_id}?tab=training` })),
      ...groups.filter((g) => localDate(g.scheduled_at) === w.today).map((g) => ({ id: g.id, at: toIso(g.scheduled_at), title: g.label, kind: "group" as const, state: g.state, href: `/coach/calendar?group=${g.id}` })),
    ];
    return ev.sort((a, b) => a.at.localeCompare(b.at));
  });
}

export async function weekSnapshot(clients: Client[], sharedClient?: PoolClient) {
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
    return { planned, completed, partial, active: clients.filter((c) => c.active).length, checkinsOpen, days };
  });
}
