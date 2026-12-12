import "server-only";
import type { PoolClient } from "pg";
import { withRequestContext } from "@/lib/cloudsql-client";
import { requestIdentity } from "./auth";

export async function asUser<T>(fn:(db:PoolClient)=>Promise<T>) {
  const ctx=await (await requestIdentity()).context();
  if(!ctx.uid) throw new Error("login_required");
  return withRequestContext(ctx,fn);
}

export function preferences(id:string) {
  return asUser(async db=>{
    const result=await db.query<{tier:string|null;welcome_seen:boolean;tour_seen:boolean;arm:string|null;leg:string|null;starts_on:string|null}>(`
      select coalesce(m.tier,o.tier) tier,p.welcome_seen,p.tour_seen,p.arm,p.leg,m.starts_on::text
      from public.onboarding o left join public.trainee_preferences p using(relationship_id)
      left join public.memberships m on m.relationship_id=o.relationship_id and m.status='active'
      where o.relationship_id=$1 and o.completed_at is not null`,[id]);
    return result.rows[0];
  });
}
