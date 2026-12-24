"use server";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { searchTerm, searchText } from "@/server/exercise-catalog";

export type Choice = {id: string; name: string; category: string};
export type Options = {items: Choice[]; more: boolean};
export async function options(kind: "exercise"|"client"|"program", query: string, page: number): Promise<Options> {
  await requireCoach();
  if (!["exercise","client","program"].includes(kind) || typeof query !== "string" || query.length > 160 ||
      !Number.isSafeInteger(page) || page < 1 || page > 2147483647) throw Error("invalid search");
  const statement = kind === "exercise" ? `
    select e.id,e.name,e.category from public.exercises e
    where e.coach_id=auth.uid() and e.archived_at is null
      and ($1='%%' or ${searchText} ilike $1 escape '!')
    order by e.name,e.id` : kind === "program" ? `
    select p.id,p.name,'גרסה '||p.latest_version as category from public.programs p
    where p.coach_id=auth.uid() and p.archived_at is null and ($1='%%' or p.name ilike $1 escape '!')
    order by p.updated_at desc,p.id` : `
    select r.id,coalesce(nullif(o.full_name,''),nullif(p.display_name,''),'מתאמנת') as name,'' as category
    from public.coach_trainees r join public.profiles p on p.id=r.trainee_id
    left join public.onboarding o on o.relationship_id=r.id
    where r.coach_id=auth.uid() and r.active
      and ($1='%%' or o.full_name ilike $1 escape '!'
        or coalesce(nullif(p.display_name,''),'מתאמנת') ilike $1 escape '!')
    order by name,r.id`;
  const size = 30;
  const result = await asUser(db=>db.query<Choice>(statement+" limit $2 offset $3",
    [searchTerm(query.trim()),size+1,(page-1)*size]));
  return {items:result.rows.slice(0,size),more:result.rows.length>size};
}
