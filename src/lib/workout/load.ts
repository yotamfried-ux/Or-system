import { asUser } from "@/server/trainee";
import { currentLink } from "@/server/app-origin";
import "server-only";
import type { PoolClient } from "pg";
import { getSession } from "../session";
import { demoFor } from "../demos";

const toIso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : v);

export type WorkoutSet = { weightEntered: boolean; ordinal: number; prescribedReps: number | null; prescribedRepsMax?: number | null; prescribedSeconds?: number | null; restSeconds: number; rpe: number | null; rir: number | null; notes: string | null; weightKg: number | null; reps: number | null; seconds?: number | null; completed: boolean };
type Coaching = {id:string; name_en:string;category:string;muscles:string;key_points:string;common_mistakes:string};
/** What the trainee already wrote to Or about this exercise in this workout. */
export type ExerciseNote = { id: string; text: string };
export type WorkoutItem = {
  notes?: ExerciseNote[];
  coaching?:Coaching;
  id: string; groupOrder: number; exerciseOrder: number; groupType: "regular" | "superset" | "triset" | "drop_set" | "giant_set"; kind: "prescribed" | "bonus";
  exerciseId: string; prescribedExerciseId: string; name: string; instructions: string; sets: WorkoutSet[];
  previous: { at: string; sets: { ordinal: number; weightKg: number | null; reps: number | null; seconds?: number | null }[] } | null;
  /** The heaviest completed set of this exercise before this workout. Missing in a copy that an earlier version of the screen kept. */
  best?: number | null;
  hasAlternatives: boolean; video: { url: string } | null; demo: string | null;
};
export type LoadedWorkout = {
  sessionId: string; calendarWorkoutId: string; state: "active" | "partial" | "completed"; revision: number;
  title: string; scheduledAt: string; items: WorkoutItem[]; bonuses: WorkoutChoices;
};

const OPEN_NAME = "אימון פרונטלי";
export type WorkoutChoices = { items:{id:string;name:string}[]; more:boolean };
export async function workoutChoices(client:PoolClient,sessionId:string,itemId:string|null,page:number):Promise<WorkoutChoices> {
  const size=10;
  const scope = `select s.id,s.relationship_id from public.workout_sessions s
    join public.coach_trainees r on r.id=s.relationship_id and r.trainee_id=auth.uid()
    where s.id=$1 and s.state='active' and r.active`;
  // No caller-provided exercise or relationship decides the eligible choices.
  const statement = itemId===null ? `
    select e.id,e.name from (${scope}) w
    join public.trainee_bonuses b on b.relationship_id=w.relationship_id
    join public.exercises e on e.id=b.exercise_id and e.archived_at is null
    order by e.name collate "C",e.id limit $2 offset $3` : `
    with chosen as (
      select i.* from (${scope}) w join public.workout_items i on i.session_id=w.id and i.id=$4
    ), options as (
      select e.id,e.name from chosen i
      join public.exercise_alternatives a on a.exercise_id=i.prescribed_exercise_id
      join public.exercises e on e.id=a.alternative_id and e.archived_at is null
      where e.id<>i.exercise_id
      union all
      select i.prescribed_exercise_id,i.prescribed_display_name from chosen i
      where i.prescribed_exercise_id<>i.exercise_id
    )
    select id,name from options order by name collate "C",id limit $2 offset $3`;
  const {rows}=await client.query<{id:string;name:string}>(statement,
    [sessionId,size+1,(page-1)*size,...(itemId===null?[]:[itemId])]);
  return {items:rows.slice(0,size),more:rows.length>size};
}

/**
 * Reads the canonical session for a calendar workout under RLS. Read-only: it
 * never opens a session (opening is an explicit trainee action, startWorkout).
 */
export async function loadWorkout(calendarWorkoutId: string): Promise<LoadedWorkout | { error: string } | { notStarted: true; title: string; scheduledAt: string; open: boolean; minutes: number; state: string }> {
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
    // A workout without a program has a session once Or wrote down that it took place, and nothing in it to show.
    const isOpen = s?.state === "completed" && (await client.query("select from calendar_workouts where id = $1 and assignment_id is null", [calendarWorkoutId])).rowCount === 1;
    if (!s || isOpen) {
      const { rows: cals } = await client.query<{
        id: string;
        scheduled_at: Date | string;
        workout_key: string | null;
        assignment_id: string | null;
        state: string;
        minutes: number;
      }>(
        "select id, scheduled_at, workout_key, assignment_id, state, duration_minutes as minutes from calendar_workouts where id = $1 limit 1",
        [calendarWorkoutId],
      );
      const c = cals[0];
      if (!c) return { error: "not_found" };
      return {
        notStarted: true,
        title: c.assignment_id && c.workout_key ? await nameForWithClient(client, c.assignment_id, c.workout_key) : OPEN_NAME,
        scheduledAt: toIso(c.scheduled_at),
        open: !c.assignment_id, minutes: c.minutes, state: c.state,
      };
    }

    const [calR, itemsR, setsR, notesR] = await Promise.all([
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
        prescribed_reps: number | null;
        prescribed_reps_max: number | null;
        prescribed_seconds: number | null;
        seconds: number | null;
        rest_seconds: number;
        rpe: number | string | null;
        rir: number | null;
        notes: string | null;
        weight_kg: number | string | null;
        weight_entered: boolean;
        reps: number | null;
        completed: boolean;
      }>(
        "select item_id, ordinal, prescribed_reps, prescribed_reps_max, prescribed_seconds, seconds, rest_seconds, rpe, rir, notes, weight_kg, weight_entered, reps, completed from workout_sets where session_id = $1 order by ordinal asc",
        [s.id],
      ),
      client.query<ExerciseNote & { item_id: string }>("select id, item_id, body as text from exercise_notes where session_id = $1 order by created_at, id", [s.id]),
    ]);

    const cal = calR.rows[0];
    const items = itemsR.rows;
    const sets = setsR.rows;
    const title = cal ? await nameForWithClient(client, cal.assignment_id, cal.workout_key) : "האימון שלך";

    // Finished views show the session snapshot only. Never mix subsequent library
    // edits, bonus assignments, videos or more recent results into a saved workout.
    const active = s.state === "active";
    const swappable = new Set(active ? (await client.query<{id:string}>(`
      select i.id from public.workout_items i where i.session_id=$1 and
        (i.exercise_id<>i.prescribed_exercise_id or exists(
          select from public.exercise_alternatives a
          join public.exercises e on e.id=a.alternative_id and e.archived_at is null
          where a.exercise_id=i.prescribed_exercise_id and e.id<>i.exercise_id
        ))`,[s.id])).rows.map(row=>row.id) : []);
    const videos = active ? (await client.query<{ exercise_id: string; url: string }>(
      `select distinct on (exercise_id) exercise_id, url from exercise_videos where exercise_id = any($1::uuid[])
       and reviewed_at is not null and withdrawn_at is null order by exercise_id, reviewed_at desc, id`,
      [items.map(it => it.exercise_id)],
    )).rows : [];
    const bonuses = active ? await workoutChoices(client,s.id,null,1) : {items:[],more:false};
    const cues = active ? (await client.query<Coaching>(
      "select id,name_en,category,muscles,key_points,common_mistakes from public.exercises where id=any($1::uuid[])",
      [items.map(it => it.exercise_id)],
    )).rows : [];

    const best = new Map<string, number | null>();
    const prior = new Map<string, NonNullable<WorkoutItem["previous"]>>();
    if (active) {
      const [heaviest, { rows }] = await Promise.all([client.query<{ exercise_id: string; weight: number | null }>(
        "select exercise_id, weight_kg::float8 as weight from or_private.exercise_history($1,$2,now())",
        [s.relationship_id, items.map((it) => it.exercise_id)]), client.query<{
        id: string; past_at: Date | string; set_ordinal: number;
        weight_kg: number | string | null; reps: number | null; seconds: number | null;
      }>(`select i.id, p.past_at, p.set_ordinal, p.weight_kg, p.reps, p.seconds
          from workout_items i cross join lateral prior_exercise_performance_v2(i.session_id, i.id) p
          where i.session_id = $1 order by i.id, p.item_order, p.exercise_order, p.set_ordinal`, [s.id])]);
      for (const x of heaviest.rows) best.set(x.exercise_id, x.weight);
      for (const row of rows) {
        const result = prior.get(row.id) ?? { at: toIso(row.past_at), sets: [] };
        result.sets.push({ ordinal: row.set_ordinal, weightKg: row.weight_kg === null ? null : Number(row.weight_kg), reps: row.reps, seconds: row.seconds });
        prior.set(row.id, result);
      }
    }

    return {
      sessionId: s.id,
      calendarWorkoutId,
      state: s.state,
      revision: Number(s.revision),
      title,
      scheduledAt: cal ? toIso(cal.scheduled_at) : "",
      items: items.map((it) => {
        const coaching=cues.find(c=>c.id===it.exercise_id);
        const v=videos.find(x=>x.exercise_id===it.exercise_id);
        return {
        id: it.id,
        groupOrder: it.group_order,
        exerciseOrder: it.exercise_order,
        groupType: it.group_type as WorkoutItem["groupType"],
        kind: it.kind as WorkoutItem["kind"],
        exerciseId: it.exercise_id,
        prescribedExerciseId: it.prescribed_exercise_id,
        name: it.display_name,
        instructions: it.instructions, coaching,
        sets: sets
          .filter((x) => x.item_id === it.id)
          .map((x) => ({
            ordinal: x.ordinal,
            prescribedReps: x.prescribed_reps,
            prescribedRepsMax: x.prescribed_reps_max,
            prescribedSeconds: x.prescribed_seconds,
            seconds: x.seconds,
            restSeconds: x.rest_seconds,
            rpe: x.rpe === null ? null : Number(x.rpe),
            rir: x.rir,
            notes: x.notes,
            weightEntered: x.weight_entered,
            weightKg: x.weight_kg === null ? null : Number(x.weight_kg),
            reps: x.reps,
            completed: x.completed,
          })),
        notes: notesR.rows.filter((n) => n.item_id === it.id).map(({ id, text }) => ({ id, text })),
        previous: prior.get(it.id) ?? null,
        best: best.get(it.exercise_id) ?? null,
        hasAlternatives: swappable.has(it.id),
        video: v ? { url: currentLink(v.url) } : null,
        // The coach's own approved video replaces the stock demonstration.
        demo: active && !v ? demoFor(coaching?.name_en, it.display_name) : null,
      };}),
      bonuses,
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
