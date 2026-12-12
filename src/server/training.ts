import "server-only";
import { asUser } from "./trainee";
import { baseline, recommend, type Defaults } from "@/lib/programs/training";

export const defaults = () => asUser(async db=>(await db.query<Defaults>(
  "select rep_min,rep_max,rest,accessory,sets,rir,weeks from public.training_defaults where coach_id=auth.uid()"
)).rows[0] ?? baseline);

export const templates = () => asUser(async db=>(await db.query<{program_id:string;audience:string;category:string}>(
  "select * from public.template_tags"
)).rows);

export const recommendations = (program:string,weeks:number|null) => asUser(async db=>{
  const {rows} = await db.query<{relationship_id:string;days:number;scores:{load?:number;recovery?:number}|null}>(`
    select distinct on (a.relationship_id) a.relationship_id,
      (now() at time zone 'Asia/Jerusalem')::date -
      (a.assigned_at at time zone 'Asia/Jerusalem')::date as days,
      (select scores from public.checkins where relationship_id=a.relationship_id
        and submitted_at>=greatest(a.assigned_at,now()-interval '30 days') order by submitted_at desc limit 1) scores
    from public.program_assignments a
    where a.program_id=$1 and a.ended_at is null
    order by a.relationship_id,a.assigned_at desc`,[program]);
  return rows.map(r=>({id:r.relationship_id,reasons:recommend(weeks,r.days,r.scores)})).filter(r=>r.reasons.length);
});
