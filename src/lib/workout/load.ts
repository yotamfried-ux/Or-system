import { asUser } from "@/server/trainee";
import "server-only";
import type { PoolClient } from "pg";
import { getSession } from "../session";

const toIso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : v);

export type WorkoutSet = { ordinal: number; prescribedReps: number; restSeconds: number; rpe: number | null; rir: number | null; notes: string | null; weightKg: number | null; reps: number | null; completed: boolean };
type Coaching = {id:string; name_en:string;category:string;muscles:string;key_points:string;common_mistakes:string};
export type WorkoutItem = {
  coaching?:Coaching;
  id: string; groupOrder: number; exerciseOrder: number; groupType: "regular" | "superset" | "drop_set" | "giant_set"; kind: "prescribed" | "bonus";
  exerciseId: string; prescribedExerciseId: string; name: string; instructions: string; sets: WorkoutSet[];
  previous: { at: string; sets: { ordinal: number; weightKg: number | null; reps: number | null }[] } | null;
  alternatives: { id: string; name: string }[]; video: { url: string } | null;
};
export type LoadedWorkout = {
  sessionId: string; calendarWorkoutId: string; state: "active" | "partial" | "completed"; revision: number;
  title: string; scheduledAt: string; items: WorkoutItem[]; bonuses: { exerciseId: string; name: string }[];
};

/**
 * Reads the canonical session for a calendar workout under RLS. Read-only: it
 * never opens a session (opening is an explicit trainee action, startWorkout).
 */
export async function loadWorkout(calendarWorkoutId: string): Promise<LoadedWorkout | { error: string } | { notStarted: true; title: string; scheduledAt: string }> {
  const session = await getSession();
  if (!session) return { error: "not_authenticated" };

  return asUser(async (client) => {
    const { rows: sessions } = await client.query<{
      id: string;
      state: LoadedWorkout["state"];
      revision: number;
      relationship_id: string;
    }>(
      "select id, state, revision, relationship_id from workout_sessions where calendar_workout_id = $1 limit 1",
      [calendarWorkoutId],
    );
    const s = sessions[0];
    if (!s) {
      const { rows: cals } = await client.query<{
        id: string;
        scheduled_at: Date | string;
        workout_key: string;
        assignment_id: string;
        state: string;
      }>(
        "select id, scheduled_at, workout_key, assignment_id, state from calendar_workouts where id = $1 limit 1",
        [calendarWorkoutId],
      );
      const c = cals[0];
      if (!c) return { error: "not_found" };
      return {
        notStarted: true,
        title: await nameForWithClient(client, c.assignment_id, c.workout_key),
        scheduledAt: toIso(c.scheduled_at),
      };
    }

    const [calR, itemsR, setsR] = await Promise.all([
      client.query<{ id: string; scheduled_at: Date | string; workout_key: string; assignment_id: string }>(
        "select id, scheduled_at, workout_key, assignment_id from calendar_workouts where id = $1 limit 1",
        [calendarWorkoutId],
      ),
      client.query<{
        id: string;
        group_order: number;
        exercise_order: number;
        group_type: string;
        kind: string;
        exercise_id: string;
        prescribed_exercise_id: string;
        display_name: string;
        instructions: string;
      }>(
        "select id, group_order, exercise_order, group_type, kind, exercise_id, prescribed_exercise_id, display_name, instructions from workout_items where session_id = $1 order by group_order asc, exercise_order asc",
        [s.id],
      ),
      client.query<{
        item_id: string;
        ordinal: number;
        prescribed_reps: number;
        rest_seconds: number;
        rpe: number | string | null;
        rir: number | null;
        notes: string | null;
        weight_kg: number | string | null;
        reps: number | null;
        completed: boolean;
      }>(
        "select item_id, ordinal, prescribed_reps, rest_seconds, rpe, rir, notes, weight_kg, reps, completed from workout_sets where session_id = $1 order by ordinal asc",
        [s.id],
      ),
    ]);

    const cal = calR.rows[0];
    const items = itemsR.rows;
    const sets = setsR.rows;
    const title = cal ? await nameForWithClient(client, cal.assignment_id, cal.workout_key) : "האימון שלך";

    const exerciseIds = [...new Set(items.map((i) => i.prescribed_exercise_id))];
    const [altsR, videosR, bonusesR] = await Promise.all([
      exerciseIds.length
        ? client.query<{ exercise_id: string; alternative_id: string }>(
            "select exercise_id, alternative_id from exercise_alternatives where exercise_id = any($1::uuid[])",
            [exerciseIds],
          )
        : Promise.resolve({ rows: [] as { exercise_id: string; alternative_id: string }[] }),
      exerciseIds.length
        ? client.query<{
            exercise_id: string;
            url: string;
            reviewed_at: Date | string | null;
            withdrawn_at: Date | string | null;
          }>(
            "select exercise_id, url, reviewed_at, withdrawn_at from exercise_videos where exercise_id = any($1::uuid[])",
            [exerciseIds],
          )
        : Promise.resolve({
            rows: [] as {
              exercise_id: string;
              url: string;
              reviewed_at: Date | string | null;
              withdrawn_at: Date | string | null;
            }[],
          }),
      client.query<{ exercise_id: string }>(
        "select exercise_id from trainee_bonuses where relationship_id = $1",
        [s.relationship_id],
      ),
    ]);
    const cues = items.length
      ? await client.query<Coaching>(
          "select id,name_en,category,muscles,key_points,common_mistakes from public.exercises where id=any($1::uuid[])",
          [items.map((it) => it.exercise_id)],
        )
      : { rows: [] as Coaching[] };
    const alts = altsR.rows;
    const videos = videosR.rows;
    const bonuses = bonusesR.rows;

    const altIds = [...new Set([...alts.map((a) => a.alternative_id), ...bonuses.map((b) => b.exercise_id)])];
    const namesR = altIds.length
      ? await client.query<{ id: string; name: string }>(
          "select id, name from exercises where id = any($1::uuid[])",
          [altIds],
        )
      : { rows: [] as { id: string; name: string }[] };
    const nameOf = new Map(namesR.rows.map((n) => [n.id, n.name]));

    const priorByItem = new Map<string, { at: string; sets: { ordinal: number; weightKg: number | null; reps: number | null }[] }>();
    if (items.length) {
      const { rows: priorRows } = await client.query<{
        item_id: string;
        past_at: Date | string;
        set_ordinal: number;
        weight_kg: number | string | null;
        reps: number | null;
      }>(
        `select u.item_id, p.past_at, p.set_ordinal, p.weight_kg, p.reps
         from unnest($2::uuid[]) as u(item_id)
         join lateral public.prior_exercise_performance_v1($1::uuid, u.item_id) as p on true
         order by u.item_id, p.set_ordinal asc`,
        [s.id, items.map((it) => it.id)],
      );
      for (const r of priorRows) {
        let entry = priorByItem.get(r.item_id);
        if (!entry) {
          entry = { at: toIso(r.past_at), sets: [] };
          priorByItem.set(r.item_id, entry);
        }
        entry.sets.push({
          ordinal: r.set_ordinal,
          weightKg: r.weight_kg === null ? null : Number(r.weight_kg),
          reps: r.reps,
        });
      }
    }
    const prior = items.map((it) => priorByItem.get(it.id) ?? null);

    return {
      sessionId: s.id,
      calendarWorkoutId,
      state: s.state,
      revision: Number(s.revision),
      title,
      scheduledAt: cal ? toIso(cal.scheduled_at) : "",
      items: items.map((it, i) => ({
        id: it.id,
        groupOrder: it.group_order,
        exerciseOrder: it.exercise_order,
        groupType: it.group_type as WorkoutItem["groupType"],
        kind: it.kind as WorkoutItem["kind"],
        exerciseId: it.exercise_id,
        prescribedExerciseId: it.prescribed_exercise_id,
        name: it.display_name,
        instructions: it.instructions, coaching:cues.rows.find(c=>c.id===it.exercise_id),
        sets: sets
          .filter((x) => x.item_id === it.id)
          .map((x) => ({
            ordinal: x.ordinal,
            prescribedReps: x.prescribed_reps,
            restSeconds: x.rest_seconds,
            rpe: x.rpe === null ? null : Number(x.rpe),
            rir: x.rir,
            notes: x.notes,
            weightKg: x.weight_kg === null ? null : Number(x.weight_kg),
            reps: x.reps,
            completed: x.completed,
          })),
        previous: prior[i],
        alternatives: alts
          .filter((a) => a.exercise_id === it.prescribed_exercise_id)
          .map((a) => ({ id: a.alternative_id, name: nameOf.get(a.alternative_id) ?? "תרגיל חלופי" })),
        video: (() => {
          const v = videos.find(
            (x) => x.exercise_id === it.prescribed_exercise_id && x.reviewed_at && !x.withdrawn_at,
          );
          return v ? { url: v.url } : null;
        })(),
      })),
      bonuses: bonuses.map((b) => ({
        exerciseId: b.exercise_id,
        name: nameOf.get(b.exercise_id) ?? "תרגיל בונוס",
      })),
    };
  });
}

async function nameForWithClient(client: PoolClient, assignmentId: string, key: string): Promise<string> {
  const { rows: assigns } = await client.query<{ program_id: string; program_version: number }>(
    "select program_id, program_version from program_assignments where id = $1 limit 1",
    [assignmentId],
  );
  const a = assigns[0];
  if (!a) return "האימון שלך";
  const { rows: versions } = await client.query<{ workouts: { key: string; name: string }[] | null }>(
    "select workouts from program_versions where program_id = $1 and version = $2 limit 1",
    [a.program_id, a.program_version],
  );
  return versions[0]?.workouts?.find((x) => x.key === key)?.name ?? "האימון שלך";
}

export async function nameFor(assignmentId: string, key: string): Promise<string> {
  const session = await getSession();
  if (!session) return "האימון שלך";
  return asUser((client) =>
    nameForWithClient(client, assignmentId, key),
  );
}
