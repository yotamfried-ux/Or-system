import "server-only";
import type { PoolClient } from "pg";
import { addDaysIso, localDate, localRangeToUtc } from "@/lib/dates";
import type { MetricRow } from "@/lib/measurements";
import { asUser } from "./trainee";

export type Kept = { done: number; due: number };
/** Workouts of the last four weeks whose day has come, and how many of them were done. A workout of today counts once it ended, also a partial one. */
export async function keptBy(db: PoolClient, ids: string[]): Promise<Map<string, Kept>> {
  const today = localDate(new Date()), four = localRangeToUtc(addDaysIso(today, -28), addDaysIso(today, 1));
  const { rows } = await db.query<Kept & { id: string }>(`select relationship_id as id, count(*) filter (where state='completed')::int as done, count(*)::int as due
    from calendar_workouts where relationship_id = any($1::uuid[]) and state<>'cancelled' and scheduled_at >= $2 and scheduled_at < $3 and (scheduled_at < $4 or state in ('completed','partial')) group by 1`,
    [ids, four.from, four.to, localRangeToUtc(today, addDaysIso(today, 1)).from]);
  return new Map(rows.map(({ id, done, due }) => [id, { done, due }]));
}

export type Note = { on: string; from: string; text: string; pain?: boolean; /** A note about an exercise, which can be answered with the note attached. */ note?: string | null };
/** What the coach reads about one trainee's progress: the measurements, how many workouts were done, and what the trainee wrote. */
export const progressOf = (id: string) => asUser(async (db) => {
  const [rows, kept, notes] = await Promise.all([
    db.query<MetricRow>(`select measured_on::text, weight_kg::float8, steps, body_fat_percent::float8, circumferences_cm from progress_metrics where relationship_id=$1 order by measured_on desc limit 400`, [id]),
    keptBy(db, [id]),
    db.query<Note>(`select * from (
        (select measured_on::text as "on", 'במדידה' as "from", note as text, false as pain, null::uuid as note from progress_metrics where relationship_id=$1 and nullif(btrim(note),'') is not null order by measured_on desc limit 20)
        union all
        (select (created_at at time zone 'Asia/Jerusalem')::date::text, 'דיווח כאב', notes, true, null from pain_reports where relationship_id=$1 order by created_at desc limit 20)
        union all
        (select (created_at at time zone 'Asia/Jerusalem')::date::text, exercise_name, body, false, id from exercise_notes where relationship_id=$1 order by created_at desc limit 20)
        union all
        select * from (select c.scheduled_date::text, t.label, t.text, t.pain, null::uuid from checkins c cross join lateral (values
          ('בשאלון, מה עבד', c.worked, false), ('בשאלון, אתגר', c.challenge, false), ('בשאלון, מבט קדימה', c.outlook, false), ('בשאלון, הכנה למעקב', c.preparation, false), ('בשאלון, כאב', c.pain_notes, true)) t(label,text,pain)
          where c.relationship_id=$1 and c.status='submitted' and nullif(btrim(t.text),'') is not null order by c.scheduled_date desc limit 20) q
      ) x order by "on" desc limit 20`, [id]),
  ]);
  return { rows: rows.rows, kept: kept.get(id) ?? { done: 0, due: 0 }, notes: notes.rows };
}, { readOnly: true });

export type Update = { id: string; name: string; on: string; what: "metrics" | "checkin" | "workout" };
/** Which trainee has something new: the latest measurement, questionnaire or finished workout of each one. */
export const lastUpdates = (coach: string) => asUser(async (db) => (await db.query<Update>(`
  select r.id, coalesce(p.display_name,'מתאמנת') as name, to_char(u.at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as "on", u.what
  from coach_trainees r left join profiles p on p.id=r.trainee_id
  left join lateral (select * from (
      (select updated_at as at, 'metrics' as what from progress_metrics where relationship_id=r.id order by updated_at desc limit 1)
      union all (select submitted_at, 'checkin' from checkins where relationship_id=r.id and status='submitted' order by submitted_at desc nulls last limit 1)
      union all (select finished_at, 'workout' from workout_sessions where relationship_id=r.id and finished_at is not null order by finished_at desc limit 1)
    ) x where x.at is not null order by x.at desc limit 1) u on true
  where r.active and r.coach_id=$1 order by u.at desc nulls last, name, r.id`, [coach])).rows, { readOnly: true });

export type Measured = MetricRow & { id: string; name: string; at: string };
/** The newest measurement of each trainee who measured in the last seven days, the latest first. */
export const newMeasurements = async (db: PoolClient) => (await db.query<Measured>(`
  select r.id, coalesce(p.display_name,'מתאמנת') as name, to_char(m.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as at,
    m.measured_on::text, m.weight_kg::float8, m.steps, m.body_fat_percent::float8, m.circumferences_cm
  from coach_trainees r left join profiles p on p.id=r.trainee_id
  cross join lateral (select * from progress_metrics where relationship_id=r.id order by updated_at desc limit 1) m
  where r.active and r.coach_id=auth.uid() and m.updated_at>now()-interval '7 days' order by m.updated_at desc, r.id limit 3`)).rows;
