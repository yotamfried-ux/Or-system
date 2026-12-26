import "server-only";
import type { PoolClient } from "pg";
import { readTogether, withRequestContext } from "@/lib/cloudsql-client";
import { localDate } from "@/lib/dates";
import { requestIdentity } from "./auth";

export async function asUser<T>(fn:(db:PoolClient)=>Promise<T>,options?:{readOnly?:boolean}) {
  const ctx=await (await requestIdentity()).context();
  if(!ctx.uid) throw new Error("login_required");
  return withRequestContext(ctx,fn,options);
}

/** For a page that only reads: all that `fn` asks goes over one connection (see readTogether). */
export async function readPage<T>(fn:()=>Promise<T>) {
  const ctx=await (await requestIdentity()).context();
  if(!ctx.uid) throw new Error("login_required");
  return readTogether(ctx,fn);
}

export function preferences(id:string) {
  return asUser(async db=>{
    const result=await db.query<{tier:string|null;welcome_seen:boolean;tour_seen:boolean;arm:string|null;leg:string|null;hide_weight:boolean;starts_on:string|null}>(`
      select coalesce(m.tier,o.tier) tier,p.welcome_seen,p.tour_seen,p.arm,p.leg,coalesce(p.hide_weight,false) hide_weight,m.starts_on::text
      from public.onboarding o left join public.trainee_preferences p using(relationship_id)
      left join public.memberships m on m.relationship_id=o.relationship_id and m.status='active'
      where o.relationship_id=$1 and o.completed_at is not null`,[id]);
    return result.rows[0];
  });
}

export type Freeze={starts_on:string;ends_on:string;now:boolean};
/** The freeze that is running, or the next one. `ends_on` is the first day after it. */
export function currentFreeze(id:string) {
  return asUser(async db=>(await db.query<Freeze>(`
    select f.starts_on::text,f.ends_on::text,f.starts_on<=$2::date as now
    from public.membership_freezes f join public.memberships m on m.id=f.membership_id
    where m.relationship_id=$1 and m.status='active' and f.cancelled_at is null and f.ends_on>$2::date
    order by f.starts_on limit 1`,[id,localDate(new Date())])).rows[0]??null);
}

export type ProteinLog={goal:number|null;days:{day:string;grams:number|null}[]};
/** The last seven days of the protein diary, newest first. Null when the plan does not use protein. */
export function proteinLog(id:string) {
  return asUser(async db=>{
    const settings=(await db.query<{mode:string;goal:number|null}>(
      "select protein_mode as mode,daily_protein_target_grams::float8 as goal from public.nutrition_settings_v1($1)",[id])).rows[0];
    if(!settings||settings.mode==="hidden") return null;
    const days=(await db.query<{day:string;grams:number|null}>(`
      select d::date::text as day,p.grams::float8 as grams
      from generate_series($2::date-6,$2::date,interval '1 day') d
      left join public.protein_entries p on p.relationship_id=$1 and p.consumed_on=d::date order by d desc`,[id,localDate(new Date())])).rows;
    return {goal:settings.goal,days} satisfies ProteinLog;
  });
}
