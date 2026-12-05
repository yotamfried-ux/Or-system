import "server-only";
import { supabaseServer } from "./supabase/server";
import { must } from "./supabase/must";
import { coachClients, type Client } from "./coach";
import { localDate, localRangeToUtc, weekRange } from "./dates";

export type ClientRow = Client & {
  tier: string | null; endsOn: string | null; remaining: number | null; membershipStatus: string | null;
  weekPlanned: number; weekDone: number; lastWorkoutAt: string | null;
  /** Sunday-first local days of this week; counts exclude cancelled workouts. */
  weekDays: { date: string; planned: number; done: number; partial: number; past: boolean; today: boolean }[];
  signals: { key: "pain" | "checkin_low" | "checkin_due" | "ending" | "health" | "none"; label: string }[];
  /** Next follow-up (check-in) date from the trainee's own schedule, or the plan-tier default (e.g. weekly). */
  nextFollowUp: { date: string; cadence: "weekly" | "fortnightly" | "monthly"; overdue: boolean } | null;
};

const cadenceLabel = { weekly: "שבועי", fortnightly: "דו־שבועי", monthly: "חודשי" } as const;
export const followUpCadence = (c: keyof typeof cadenceLabel) => cadenceLabel[c];

/** First occurrence of the cadence on or after `today` (YYYY-MM-DD), counted from the schedule's anchor date. */
export function nextOccurrence(anchor: string, cadence: keyof typeof cadenceLabel, today: string): string {
  const d = new Date(anchor + "T12:00:00Z"); const t = new Date(today + "T12:00:00Z");
  if (d >= t) return anchor;
  if (cadence === "monthly") {
    const day = d.getUTCDate(); let months = (t.getUTCFullYear() - d.getUTCFullYear()) * 12 + t.getUTCMonth() - d.getUTCMonth();
    const at = (n: number) => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1, 12)); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0, 12)).getUTCDate(); x.setUTCDate(Math.min(day, last)); return x; };
    if (at(months) < t) months++;
    return at(months).toISOString().slice(0, 10);
  }
  const step = cadence === "weekly" ? 7 : 14; const days = Math.round((t.getTime() - d.getTime()) / 86400000);
  const k = Math.ceil(days / step); const x = new Date(d.getTime() + k * step * 86400000);
  return x.toISOString().slice(0, 10);
}

/** One canonical list (SUX03): relationship + membership + this week's plan + open signals, all under RLS. */
export async function clientRows(): Promise<ClientRow[]> {
  const supabase = await supabaseServer();
  const clients = await coachClients();
  const rels = clients.map((c) => c.relationshipId);
  if (!rels.length) return [];
  const w = weekRange(); const r = localRangeToUtc(w.start, w.end);
  const [members, cal, last, notes, checkins] = await Promise.all([
    supabase.from("memberships").select("relationship_id, tier, ends_on, remaining_sessions, status").in("relationship_id", rels).eq("status", "active"),
    supabase.from("calendar_workouts").select("relationship_id, scheduled_at, state").in("relationship_id", rels).gte("scheduled_at", r.from).lt("scheduled_at", r.to),
    supabase.from("workout_sessions").select("relationship_id, finished_at").in("relationship_id", rels).not("finished_at", "is", null).order("finished_at", { ascending: false }).limit(500),
    supabase.from("notifications").select("relationship_id, kind").is("read_at", null).in("kind", ["pain_reported", "checkin_low_score"]),
    supabase.from("checkins").select("relationship_id, status, scheduled_date").in("relationship_id", rels).neq("status", "submitted"),
  ]);
  const sched = must(await supabase.from("checkin_schedules").select("relationship_id, tier, cadence, anchor_date, enabled").eq("enabled", true), true) ?? [];
  const m = must(members, true) ?? [], c = must(cal, true) ?? [], l = must(last, true) ?? [], n = must(notes, true) ?? [], k = must(checkins, true) ?? [];
  const soon = new Date(); soon.setDate(soon.getDate() + 14); const soonIso = localDate(soon);
  return clients.map((cl) => {
    const mem = m.find((x) => x.relationship_id === cl.relationshipId);
    const week = c.filter((x) => x.relationship_id === cl.relationshipId && w.days.includes(localDate(x.scheduled_at)) && x.state !== "cancelled");
    const signals: ClientRow["signals"] = [];
    if (n.some((x) => x.relationship_id === cl.relationshipId && x.kind === "pain_reported")) signals.push({ key: "pain", label: "דיווח כאב" });
    if (n.some((x) => x.relationship_id === cl.relationshipId && x.kind === "checkin_low_score")) signals.push({ key: "checkin_low", label: "ציון נמוך בשאלון" });
    if (k.some((x) => x.relationship_id === cl.relationshipId)) signals.push({ key: "checkin_due", label: "שאלון פתוח" });
    if (mem && mem.ends_on <= soonIso) signals.push({ key: "ending", label: "מסגרת מסתיימת" });
    const sc = sched.find((x) => x.relationship_id === cl.relationshipId) ?? (mem ? sched.find((x) => !x.relationship_id && x.tier === mem.tier) : undefined);
    const open = k.filter((x) => x.relationship_id === cl.relationshipId).sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))[0];
    const nextFollowUp: ClientRow["nextFollowUp"] = !sc ? null : open
      ? { date: open.scheduled_date, cadence: sc.cadence as "weekly", overdue: open.status === "overdue" || open.scheduled_date < w.today }
      : { date: nextOccurrence(sc.anchor_date, sc.cadence as "weekly", w.today), cadence: sc.cadence as "weekly", overdue: false };
    return {
      ...cl, tier: mem?.tier ?? null, endsOn: mem?.ends_on ?? null, remaining: mem?.remaining_sessions ?? null, membershipStatus: mem?.status ?? null,
      weekPlanned: week.length, weekDone: week.filter((x) => x.state === "completed").length,
      weekDays: w.days.map((date) => { const d = week.filter((x) => localDate(x.scheduled_at) === date); return { date, planned: d.length, done: d.filter((x) => x.state === "completed").length, partial: d.filter((x) => x.state === "partial").length, past: date < w.today, today: date === w.today }; }),
      lastWorkoutAt: l.find((x) => x.relationship_id === cl.relationshipId)?.finished_at ?? null, signals, nextFollowUp,
    };
  });
}

export const tierLabel: Record<string, string> = { basic: "ליווי Basic", premium: "ליווי Premium", personal: "אימונים אישיים", group: "קבוצתי" };
