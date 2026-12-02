import "server-only";
import { must } from "./supabase/must";
import { supabaseServer } from "./supabase/server";
import { localDate, localRangeToUtc, weekRange } from "./dates";

export type Client = { relationshipId: string; traineeId: string; name: string; active: boolean };

export async function coachClients(): Promise<Client[]> {
  const supabase = await supabaseServer();
  const rels = must(await supabase.from("coach_trainees").select("id, trainee_id, active").order("created_at"), true);
  const ids = (rels ?? []).map((r) => r.trainee_id);
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, display_name").in("id", ids) : { data: [] as { id: string; display_name: string | null }[] };
  const name = new Map((profiles ?? []).map((p) => [p.id, p.display_name ?? "מתאמנת"]));
  return (rels ?? []).map((r) => ({ relationshipId: r.id, traineeId: r.trainee_id, name: name.get(r.trainee_id) ?? "מתאמנת", active: r.active }));
}

export type QueueItem = { key: string; kind: "pain" | "checkin_low" | "checkin_overdue" | "membership_ending" | "health_expired" | "health_clearance"; urgent: boolean;
  relationshipId: string; who: string; what: string; when?: string; href: string; action: string; notificationIds: string[] };

/** SUX05: prioritized, de-duplicated attention queue; urgent pain reports first, never hidden. */
export async function attentionQueue(clients: Client[]): Promise<QueueItem[]> {
  const supabase = await supabaseServer();
  const byRel = new Map(clients.map((c) => [c.relationshipId, c]));
  const notes = must(await supabase.from("notifications").select("id, relationship_id, kind, urgency, dedupe_key, created_at").is("read_at", null).in("kind", ["pain_reported", "checkin_low_score", "checkin_overdue"]).order("created_at", { ascending: false }).limit(200), true);
  const items: QueueItem[] = [];
  const painIds = (notes ?? []).filter((n) => n.kind === "pain_reported").map((n) => n.dedupe_key.split(":")[1]).filter(Boolean);
  const { data: pains } = painIds.length ? await supabase.from("pain_reports").select("id, notes, created_at, relationship_id").in("id", painIds) : { data: [] as { id: string; notes: string; created_at: string; relationship_id: string }[] };
  const seen = new Set<string>();
  for (const n of notes ?? []) {
    const c = byRel.get(n.relationship_id); if (!c) continue;
    const dedupe = `${n.kind}:${n.relationship_id}`;
    if (n.kind !== "pain_reported" && seen.has(dedupe)) { items.find((i) => i.key === dedupe)?.notificationIds.push(n.id); continue; }
    seen.add(dedupe);
    if (n.kind === "pain_reported") {
      const p = pains?.find((x) => x.id === n.dedupe_key.split(":")[1]);
      items.push({ key: `pain:${n.id}`, kind: "pain", urgent: true, relationshipId: c.relationshipId, who: c.name, what: `דיווח כאב: ${p?.notes ?? "פרטים בדיווח"}`, when: n.created_at, href: `/coach/clients/${c.relationshipId}?tab=tracking&pain=${p?.id ?? ""}`, action: "לצפייה בדיווח", notificationIds: [n.id] });
    } else if (n.kind === "checkin_low_score") {
      items.push({ key: dedupe, kind: "checkin_low", urgent: false, relationshipId: c.relationshipId, who: c.name, what: "ציון 1–2 בשאלון המעקב", when: n.created_at, href: `/coach/clients/${c.relationshipId}?tab=tracking`, action: "לשאלון", notificationIds: [n.id] });
    } else {
      items.push({ key: dedupe, kind: "checkin_overdue", urgent: false, relationshipId: c.relationshipId, who: c.name, what: "שאלון המעקב לא מולא במועד", when: n.created_at, href: `/coach/messages/${c.relationshipId}`, action: "לשליחת הודעה", notificationIds: [n.id] });
    }
  }
  const soon = new Date(); soon.setDate(soon.getDate() + 14);
  const ending = must(await supabase.from("memberships").select("relationship_id, ends_on, remaining_sessions, tier").eq("status", "active").lte("ends_on", localDate(soon)), true);
  for (const m of ending ?? []) {
    const c = byRel.get(m.relationship_id); if (!c) continue;
    items.push({ key: `membership:${m.relationship_id}`, kind: "membership_ending", urgent: false, relationshipId: c.relationshipId, who: c.name,
      what: `המסגרת מסתיימת ב-${m.ends_on.split("-").reverse().join(".")}${m.remaining_sessions !== null ? ` · נותרו ${m.remaining_sessions} אימונים` : ""}`, href: `/coach/clients/${c.relationshipId}?tab=membership`, action: "למסגרת", notificationIds: [] });
  }
  const health = await Promise.all(clients.filter((c) => c.active).map(async (c) => ({ c, h: (await supabase.rpc("health_status_v1", { p_relationship_id: c.relationshipId })).data as { declaration?: { state?: string }; clearance?: { state?: string } } | null })));
  for (const { c, h } of health) {
    if (h?.declaration?.state === "expired") items.push({ key: `health:${c.relationshipId}`, kind: "health_expired", urgent: false, relationshipId: c.relationshipId, who: c.name, what: "הצהרת הבריאות פגה — נדרש חידוש", href: `/coach/clients/${c.relationshipId}?tab=tracking`, action: "לפרטי הבריאות", notificationIds: [] });
    if (h?.clearance?.state === "pending_review") items.push({ key: `clear:${c.relationshipId}`, kind: "health_clearance", urgent: false, relationshipId: c.relationshipId, who: c.name, what: "אישור רפואי ממתין לבדיקה", href: `/coach/clients/${c.relationshipId}?tab=tracking`, action: "לבדיקה", notificationIds: [] });
  }
  const rank = { pain: 0, health_clearance: 1, checkin_low: 2, health_expired: 3, membership_ending: 4, checkin_overdue: 5 };
  return items.sort((a, b) => rank[a.kind] - rank[b.kind]);
}

export async function todayAgenda(clients: Client[]) {
  const supabase = await supabaseServer();
  const w = weekRange();
  const r = localRangeToUtc(w.today, w.today);
  const byRel = new Map(clients.map((c) => [c.relationshipId, c.name]));
  const [{ data: cal }, { data: groups }] = await Promise.all([
    supabase.from("calendar_workouts").select("id, relationship_id, scheduled_at, state, workout_key").gte("scheduled_at", r.from).lt("scheduled_at", r.to).neq("state", "cancelled").order("scheduled_at"),
    supabase.from("group_sessions").select("id, label, scheduled_at, state").gte("scheduled_at", r.from).lt("scheduled_at", r.to).eq("state", "planned").order("scheduled_at"),
  ]);
  const ev = [
    ...(cal ?? []).filter((c) => localDate(c.scheduled_at) === w.today).map((c) => ({ id: c.id, at: c.scheduled_at, title: byRel.get(c.relationship_id) ?? "מתאמנת", kind: "individual" as const, state: c.state, href: `/coach/clients/${c.relationship_id}?tab=training` })),
    ...(groups ?? []).filter((g) => localDate(g.scheduled_at) === w.today).map((g) => ({ id: g.id, at: g.scheduled_at, title: g.label, kind: "group" as const, state: g.state, href: `/coach/calendar?group=${g.id}` })),
  ];
  return ev.sort((a, b) => a.at.localeCompare(b.at));
}

export async function weekSnapshot(clients: Client[]) {
  const supabase = await supabaseServer();
  const w = weekRange(); const r = localRangeToUtc(w.start, w.end);
  const cal = must(await supabase.from("calendar_workouts").select("scheduled_at, state").gte("scheduled_at", r.from).lt("scheduled_at", r.to), true);
  const inWeek = (cal ?? []).filter((c) => w.days.includes(localDate(c.scheduled_at)) && c.state !== "cancelled");
  const { count: checkinsOpen } = await supabase.from("checkins").select("id", { count: "exact", head: true }).neq("status", "submitted");
  // Per local day (Sunday-first). Cancelled workouts are excluded, like the weekly totals.
  const days = w.days.map((date) => {
    const d = inWeek.filter((c) => localDate(c.scheduled_at) === date);
    return { date, planned: d.length, completed: d.filter((c) => c.state === "completed").length, partial: d.filter((c) => c.state === "partial").length, isToday: date === w.today, isPast: date < w.today };
  });
  return { planned: inWeek.length, completed: inWeek.filter((c) => c.state === "completed").length, partial: inWeek.filter((c) => c.state === "partial").length, active: clients.filter((c) => c.active).length, checkinsOpen: checkinsOpen ?? 0, days };
}
