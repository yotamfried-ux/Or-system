import "server-only";
import { asUser } from "./trainee";
import { baseline, recommend, type Defaults } from "@/lib/programs/training";

export const defaults = () => asUser(async db=>(await db.query<Defaults>(
  "select rep_min,rep_max,rest,accessory,sets,rir,weeks from public.training_defaults where coach_id=auth.uid()"
)).rows[0] ?? baseline);

/** Why a lighter week may be due for this trainee: the time on the present program, and what her last check-in said. */
export const reasonsFor = (relationshipId:string,weeks:number|null) => asUser(async db=>{
  const {rows:[r]}=await db.query<{days:number;scores:{load?:number;recovery?:number}|null}>(`
    select (now() at time zone 'Asia/Jerusalem')::date-(a.assigned_at at time zone 'Asia/Jerusalem')::date as days,
      (select c.scores from public.checkins c where c.relationship_id=a.relationship_id
        and c.submitted_at>=greatest(a.assigned_at,now()-interval '30 days') order by c.submitted_at desc limit 1) as scores
    from public.program_assignments a where a.relationship_id=$1 and a.ended_at is null order by a.assigned_at desc,a.id limit 1`,[relationshipId]);
  return r?recommend(weeks,r.days,r.scores):[];
});
