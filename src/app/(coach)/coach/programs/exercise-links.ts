"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { asUser } from "@/server/trainee";
import { requireCoach } from "@/lib/session";
import { type ActionResult, toActionError } from "@/lib/rpc";

const target = z.object({ kind:z.enum(["alternative","bonus"]), id:z.uuid() });
export type Target = z.infer<typeof target>;
type Linked = { id:string; name:string; archived:boolean; count:number|null; stamp:string|null };
export type Links = { revision:number|null; rows:Linked[]; more:boolean };
const size = 15;

export async function linkedExercises(input:Target, page:number):Promise<Links> {
  await requireCoach();
  const {kind,id}=target.parse(input);
  z.int().min(1).max(2147483647).parse(page);
  // The version and the page are read in the same statement. Keep archived
  // links reachable for removal without offering them in the picker.
  const result=await asUser(db=>db.query<Omit<Links,"more">>(`
    with source as (
      select id,revision from public.exercises
        where $4::text='alternative' and id=$1 and coach_id=auth.uid() and archived_at is null
      union all
      select id,null::int from public.coach_trainees
        where $4::text='bonus' and id=$1 and coach_id=auth.uid() and active
    ), links as (
      select alternative_id as exercise_id,null::int as count,null::text as stamp
        from public.exercise_alternatives where $4::text='alternative' and exercise_id=$1
      union all
      select exercise_id,jsonb_array_length(prescription),
        to_char(activated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
        from public.trainee_bonuses where $4::text='bonus' and relationship_id=$1
    )
    select source.revision,coalesce((
      select jsonb_agg(page order by page.name,page.id)
      from (
        select e.id,e.name,e.archived_at is not null archived,l.count,l.stamp
        from links l join public.exercises e on e.id=l.exercise_id
        where e.coach_id=auth.uid() order by e.name,e.id limit $2 offset $3
      ) page
    ),'[]') rows from source`,[id,size+1,(page-1)*size,kind]));
  const row=result.rows[0];
  if(!row) throw Error("invalid_link_source");
  return {revision:row.revision,rows:row.rows.slice(0,size),more:row.rows.length>size};
}

const change=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("alternative"),id:z.uuid(),exercise:z.uuid(),revision:z.int().positive().max(2147483647),add:z.boolean()}),
  z.object({kind:z.literal("bonus"),id:z.uuid(),exercise:z.uuid(),add:z.literal(true),
    sets:z.int().min(1).max(50),reps:z.int().min(1).max(1000),rest:z.int().min(0).max(3600)}),
  z.object({kind:z.literal("removeBonus"),id:z.uuid(),exercise:z.uuid(),stamp:z.iso.datetime()}),
]);
export type Change = z.infer<typeof change>;

export async function changeExerciseLink(input:Change):Promise<ActionResult<null>> {
  await requireCoach();
  const parsed=change.safeParse(input);
  if(!parsed.success) return {ok:false,code:"invalid",message:"יש לבדוק את פרטי התרגיל ולנסות שוב."};
  const v=parsed.data;
  try {
    if(v.kind==="alternative") {
      await asUser(db=>db.query("select public.set_exercise_alternative_v2($1,$2,$3,$4)",[v.id,v.exercise,v.add,v.revision]));
      revalidatePath("/coach/programs/exercises");
    } else {
      const sets=v.kind==="bonus" ? JSON.stringify(Array.from({length:v.sets},()=>({reps:v.reps,rest_seconds:v.rest}))) : null;
      await asUser(db=>db.query("select public.set_trainee_bonus_v2($1,$2,$3::jsonb,$4::timestamptz)",
        [v.id,v.exercise,sets,v.kind==="removeBonus"?v.stamp:null]));
      revalidatePath("/coach/clients/"+v.id);
    }
    return {ok:true,data:null};
  } catch (err) {
    const failure=err as {code?:string;message?:string};
    if(failure.code==="PT409") return {ok:false,code:"conflict",message:"הרשימה השתנתה מאז שנפתחה. יש לרענן אותה ולבדוק את הבחירה לפני שמירה נוספת."};
    return toActionError(failure);
  }
}
