import "server-only";
import { withRequestContext } from "./cloudsql-client";
import { coachClients } from "./coach";
import { localDate } from "./dates";
import { getSession } from "./session";

const toIso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : v);
const toDateStr = (v: Date | string): string => (v instanceof Date ? localDate(v) : v);

export type PainItem = { id: string; notes: string; createdAt: string; calendarWorkoutId: string | null; notificationId: string | null };
export type ProfileWorkout = { id: string; scheduledAt: string; state: string; workoutKey: string; assignmentId: string; revision: number };
export type ClientProfile = Awaited<ReturnType<typeof loadClientProfile>>;

/** Everything the coach sees about one trainee, under RLS. Health declarations are NOT readable by the coach (backend policy: trainee-only). */
export async function loadClientProfile(relationshipId: string) {
  const session = await getSession();
  if (!session) return null;
  const trainee = (await coachClients()).find((c) => c.relationshipId === relationshipId);
  if (!trainee) return null;
  const now = new Date().toISOString();
  return withRequestContext({ uid: session.userId, role: "authenticated" }, async (client) => {
    const [pains, painNotes, assigns, upcoming, past, checkins, metrics, membership] = await Promise.all([
      client.query<{ id: string; notes: string; created_at: Date | string; calendar_workout_id: string | null }>(
        "select id, notes, created_at, calendar_workout_id from pain_reports where relationship_id = $1 order by created_at desc limit 20",
        [relationshipId],
      ),
      client.query<{ id: string; dedupe_key: string }>(
        "select id, dedupe_key from notifications where relationship_id = $1 and kind = 'pain_reported' and read_at is null",
        [relationshipId],
      ),
      client.query<{ id: string; program_id: string; program_version: number; assigned_at: Date | string }>(
        "select id, program_id, program_version, assigned_at from program_assignments where relationship_id = $1 and ended_at is null order by assigned_at desc",
        [relationshipId],
      ),
      client.query<{ id: string; scheduled_at: Date | string; state: string; workout_key: string; assignment_id: string; revision: number }>(
        "select id, scheduled_at, state, workout_key, assignment_id, revision from calendar_workouts where relationship_id = $1 and scheduled_at >= $2 and state = any($3::text[]) order by scheduled_at asc limit 8",
        [relationshipId, now, ["planned", "in_progress"]],
      ),
      client.query<{ id: string; scheduled_at: Date | string; state: string; workout_key: string; assignment_id: string; revision: number }>(
        "select id, scheduled_at, state, workout_key, assignment_id, revision from calendar_workouts where relationship_id = $1 and scheduled_at < $2 order by scheduled_at desc limit 10",
        [relationshipId, now],
      ),
      client.query<{
        id: string;
        status: string;
        scheduled_date: Date | string;
        submitted_at: Date | string | null;
        weight_kg: number | null;
        previous_weight_kg: number | null;
        average_steps: number | null;
        planned_workouts: number | null;
        completed_workouts: number | null;
        partial_workouts: number | null;
        scores: Record<string, number> | null;
        worked: string | null;
        challenge: string | null;
        pain: boolean | null;
        pain_notes: string | null;
      }>(
        "select id, status, scheduled_date, submitted_at, weight_kg, previous_weight_kg, average_steps, planned_workouts, completed_workouts, partial_workouts, scores, worked, challenge, pain, pain_notes from checkins where relationship_id = $1 order by scheduled_at desc limit 6",
        [relationshipId],
      ),
      client.query<{
        measured_on: Date | string;
        weight_kg: number | null;
        steps: number | null;
        body_fat_percent: number | null;
        circumferences_cm: Record<string, number> | null;
      }>(
        "select measured_on, weight_kg, steps, body_fat_percent, circumferences_cm from progress_metrics where relationship_id = $1 order by measured_on desc limit 8",
        [relationshipId],
      ),
      (async () => {
        try {
          const { rows } = await client.query<{ membership_summary_v1: Record<string, unknown> | null }>(
            "select public.membership_summary_v1($1) as membership_summary_v1",
            [relationshipId],
          );
          return rows[0]?.membership_summary_v1 ?? null;
        } catch (err) {
          // membership_summary_v1 raises when there is no membership; that is a state, not a failure
          if (!/membership/.test((err as Error).message)) throw err;
          return null;
        }
      })(),
    ]);
    const unread = new Map(painNotes.rows.map((n) => [n.dedupe_key.split(":")[1], n.id]));
    const a = assigns.rows;
    const programIds = [...new Set(a.map((x) => x.program_id))];
    const programs = programIds.length
      ? (
          await client.query<{ id: string; name: string }>(
            "select id, name from programs where id::text = any($1::text[])",
            [programIds],
          )
        ).rows
      : [];
    const versions = await Promise.all(
      a.map(async (x) => ({
        id: x.id,
        v:
          (
            await client.query<{ workouts: unknown }>(
              "select workouts from program_versions where program_id = $1 and version = $2 limit 1",
              [x.program_id, x.program_version],
            )
          ).rows[0] ?? null,
      })),
    );
    const mapW = (w: { id: string; scheduled_at: Date | string; state: string; workout_key: string; assignment_id: string; revision: number }): ProfileWorkout => ({
      id: w.id,
      scheduledAt: toIso(w.scheduled_at),
      state: w.state,
      workoutKey: w.workout_key,
      assignmentId: w.assignment_id,
      revision: w.revision,
    });
    return {
      client: trainee,
      pains: pains.rows.map((p): PainItem => ({
        id: p.id,
        notes: p.notes,
        createdAt: toIso(p.created_at),
        calendarWorkoutId: p.calendar_workout_id,
        notificationId: unread.get(p.id) ?? null,
      })),
      assignments: a.map((x) => ({
        id: x.id,
        programId: x.program_id,
        version: x.program_version,
        assignedAt: toIso(x.assigned_at),
        name: programs.find((p) => p.id === x.program_id)?.name ?? "תוכנית",
        workouts: ((versions.find((v) => v.id === x.id)?.v?.workouts ?? []) as { key: string; name: string }[]).map((w) => ({
          key: w.key,
          name: w.name,
        })),
      })),
      upcoming: upcoming.rows.map(mapW),
      past: past.rows.map(mapW),
      checkins: checkins.rows.map((c) => ({
        ...c,
        scheduled_date: toDateStr(c.scheduled_date),
        submitted_at: c.submitted_at ? toIso(c.submitted_at) : null,
      })),
      metrics: metrics.rows.map((m) => ({
        ...m,
        measured_on: toDateStr(m.measured_on),
      })),
      membership,
    };
  });
}

export function workoutLabel(p: Pick<ClientProfile & object, "assignments">, assignmentId: string, key: string) {
  return p.assignments.find((a) => a.id === assignmentId)?.workouts.find((w) => w.key === key)?.name ?? `אימון ${key}`;
}
