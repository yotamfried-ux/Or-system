import "server-only";
import { asUser } from "./trainee";
import { baseline, recommend, type Defaults } from "@/lib/programs/training";

export const defaults = () => asUser(async db=>(await db.query<Defaults>(
  "select rep_min,rep_max,rest,accessory,sets,rir,weeks from public.training_defaults where coach_id=auth.uid()"
)).rows[0] ?? baseline);

export const recommendations = (program:string,weeks:number|null,page:number) => asUser(async db=>{
  const {rows} = await db.query<{relationship_id:string;name:string;days:number;scores:{load?:number;recovery?:number}|null}>(`
    with assigned as (select distinct on (a.relationship_id) a.relationship_id,coalesce(p.display_name,'מתאמנת') as name,
      (now() at time zone 'Asia/Jerusalem')::date -
      (a.assigned_at at time zone 'Asia/Jerusalem')::date as days,
      (select scores from public.checkins where relationship_id=a.relationship_id
        and submitted_at>=greatest(a.assigned_at,now()-interval '30 days') order by submitted_at desc limit 1) scores
    from public.program_assignments a join public.coach_trainees r on r.id=a.relationship_id and r.active join public.profiles p on p.id=r.trainee_id
    where a.program_id=$1 and a.ended_at is null
    order by a.relationship_id,a.assigned_at desc,a.id)
    select * from assigned
    where days >= $2::int * 7 or (scores->'load') >= '4'::jsonb and jsonb_typeof(scores->'load')='number'
      or (scores->'recovery') <= '2'::jsonb and jsonb_typeof(scores->'recovery')='number'
    order by relationship_id limit 21 offset $3`,[program,weeks,(page-1)*20]);
  return rows.map(r=>({id:r.relationship_id,name:r.name,reasons:recommend(weeks,r.days,r.scores)})).filter(r=>r.reasons.length);
});
