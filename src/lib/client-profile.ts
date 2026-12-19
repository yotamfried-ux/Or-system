import "server-only";
import { requestDb } from "./db/server";
import { DataError, must } from "./db/must";
import { coachClientById } from "./coach";
import { getSession } from "./session";

export const PROFILE_NOTIFICATIONS_LIMIT = 200;
export const PROFILE_ASSIGNMENTS_LIMIT = 50;

export type PainItem = { id: string; notes: string; createdAt: string; calendarWorkoutId: string | null; notificationId: string | null };
export type ProfileWorkout = { id: string; scheduledAt: string; state: string; workoutKey: string; assignmentId: string; revision: number };
export type ClientProfile = Awaited<ReturnType<typeof loadClientProfile>>;

/** Everything the coach sees about one trainee, under RLS. Health declarations are NOT readable by the coach (backend policy: trainee-only). */
export async function loadClientProfile(relationshipId: string) {
  const session = await getSession();
  if (!session) return null;
  const client = await coachClientById(session.userId, relationshipId);
  if (!client) return null;
  const storeDb = await requestDb();
  const now = new Date().toISOString();
  const [pains, painNotes, assigns, upcoming, past, checkins, metrics, membership] = await Promise.all([
    storeDb.from("pain_reports").select("id, notes, created_at, calendar_workout_id").eq("relationship_id", relationshipId).order("created_at", { ascending: false }).limit(20),
    storeDb.from("notifications").select("id, dedupe_key").eq("relationship_id", relationshipId).eq("kind", "pain_reported").is("read_at", null).order("created_at", { ascending: false }).limit(PROFILE_NOTIFICATIONS_LIMIT),
    storeDb.from("program_assignments").select("id, program_id, program_version, assigned_at").eq("relationship_id", relationshipId).is("ended_at", null).order("assigned_at", { ascending: false }).limit(PROFILE_ASSIGNMENTS_LIMIT),
    storeDb.from("calendar_workouts").select("id, scheduled_at, state, workout_key, assignment_id, revision").eq("relationship_id", relationshipId).gte("scheduled_at", now).in("state", ["planned", "in_progress"]).order("scheduled_at").limit(8),
    storeDb.from("calendar_workouts").select("id, scheduled_at, state, workout_key, assignment_id, revision").eq("relationship_id", relationshipId).lt("scheduled_at", now).order("scheduled_at", { ascending: false }).limit(10),
    storeDb.from("checkins").select("id, status, scheduled_date, submitted_at, weight_kg, previous_weight_kg, average_steps, planned_workouts, completed_workouts, partial_workouts, scores, worked, challenge, outlook, preparation, protein_goal, protein_grams, pain, pain_notes").eq("relationship_id", relationshipId).order("scheduled_at", { ascending: false }).limit(6),
    storeDb.from("progress_metrics").select("measured_on, weight_kg, steps, body_fat_percent, note, circumferences_cm").eq("relationship_id", relationshipId).order("measured_on", { ascending: false }).limit(8),
    storeDb.rpc("membership_summary_v1", { p_relationship_id: relationshipId }),
  ]);
  const unread = new Map((must(painNotes, true) ?? []).map((n) => [n.dedupe_key.split(":")[1], n.id]));
  const a = must(assigns, true) ?? [];
  const programIds = [...new Set(a.map((x) => x.program_id))];
  const { data: programs } = programIds.length ? await storeDb.from("programs").select("id, name").in("id", programIds) : { data: [] as { id: string; name: string }[] };
  const programVersions = [...new Set(a.map((x) => x.program_version))];
  const versionRows = programIds.length
    ? (must(await storeDb.from("program_versions").select("program_id, version, workouts").in("program_id", programIds).in("version", programVersions), true) ?? [])
    : [];
  const versionMap = new Map(versionRows.map((v) => [`${v.program_id}:${v.version}`, v]));
  // membership_summary_v1 raises when there is no membership; that is a state, not a failure
  if (membership.error && !/membership/.test(membership.error.message)) throw new DataError(membership.error.code ?? "unknown");
  const mapW = (w: { id: string; scheduled_at: string; state: string; workout_key: string; assignment_id: string; revision: number }): ProfileWorkout => ({ id: w.id, scheduledAt: w.scheduled_at, state: w.state, workoutKey: w.workout_key, assignmentId: w.assignment_id, revision: w.revision });
  return {
    client,
    pains: (must(pains, true) ?? []).map((p): PainItem => ({ id: p.id, notes: p.notes, createdAt: p.created_at, calendarWorkoutId: p.calendar_workout_id, notificationId: unread.get(p.id) ?? null })),
    assignments: a.map((x) => ({ id: x.id, programId: x.program_id, version: x.program_version, assignedAt: x.assigned_at, name: programs?.find((p) => p.id === x.program_id)?.name ?? "תוכנית",
      workouts: ((versionMap.get(`${x.program_id}:${x.program_version}`)?.workouts ?? []) as { key: string; name: string }[]).map((w) => ({ key: w.key, name: w.name })) })),
    upcoming: (must(upcoming, true) ?? []).map(mapW),
    past: (must(past, true) ?? []).map(mapW),
    checkins: must(checkins, true) ?? [],
    metrics: must(metrics, true) ?? [],
    membership: membership.error ? null : (membership.data as Record<string, unknown> | null),
  };
}

export function workoutLabel(p: Pick<ClientProfile & object, "assignments">, assignmentId: string, key: string) {
  return p.assignments.find((a) => a.id === assignmentId)?.workouts.find((w) => w.key === key)?.name ?? `אימון ${key}`;
}
