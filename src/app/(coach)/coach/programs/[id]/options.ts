"use server";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { searchTerm, searchText } from "@/server/exercise-catalog";

export type Choice = {id: string; name: string; category: string};
export type Options = {items: Choice[]; more: boolean};
export async function options(query: string, page: number): Promise<Options> {
  await requireCoach();
  if (typeof query !== "string" || query.length > 160 ||
      !Number.isSafeInteger(page) || page < 1 || page > 2147483647) throw Error("invalid search");
  const statement = `
    select e.id,e.name,e.category from public.exercises e
    where e.coach_id=auth.uid() and e.archived_at is null
      and ($1='%%' or ${searchText} ilike $1 escape '!')
    order by e.name,e.id`;
  const size = 30;
  const result = await asUser(db=>db.query<Choice>(statement+" limit $2 offset $3",
    [searchTerm(query.trim()),size+1,(page-1)*size]));
  return {items:result.rows.slice(0,size),more:result.rows.length>size};
}
