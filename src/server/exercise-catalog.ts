import "server-only";
import { asUser } from "./trainee";
import type { Database } from "@/types/database";

type Row = Database["public"]["Tables"]["exercises"]["Row"] & {video: string | null};
type Result = {
  items: Row[];
  area_page: number;
  area_pages: number;
  areas: {name: string; count: number}[];
  all: number;
  total: number;
  page: number;
};

// Keep wildcard characters literal in both the catalog and the program picker.
export function searchTerm(q: string) {
  return "%" + q.replace(/[!%_]/g, "!$&") + "%";
}
export const searchText = "(e.name || chr(10) || e.name_en || chr(10) || e.category || chr(10) || e.muscles)";

const pageNumber = (n: number) => Number.isSafeInteger(n) && n > 0 ? Math.min(n,2147483647) : 1;

export async function exerciseCatalog(q: string, area: string, archived: boolean, requested: number, areaPage: number) {
  // One snapshot for totals, page clamping and detail.
  return asUser(async db => (await db.query<Result>(`
    with owned as materialized (
      select e.id,e.name,e.category,${searchText} ilike $2 escape '!' as found from public.exercises e
      where e.coach_id=(select auth.uid()) and (e.archived_at is not null)=$1
    ), matching as materialized (
      select id,name from owned where ($2='%%' or found) and ($3='' or category=$3)
    ), bounds as (
      select count(*)::int as total,least($4::int,greatest(1,ceil(count(*)/30.0)::int)) as page from matching
    ), selected as (
      select id from matching order by name,id limit 30 offset (select (page-1)*30 from bounds)
    ), detail as (
      select e.*, (select v.url from public.exercise_videos v where v.exercise_id=e.id
        and v.reviewed_at is not null and v.withdrawn_at is null order by v.reviewed_at desc,v.id limit 1) as video
      from selected s join public.exercises e on e.id=s.id
    ), area_counts as materialized (
      select category as name,count(*) as count from owned group by category
    ), area_bounds as (
      select least($5::int,pages) as area_page,pages as area_pages
      from (select greatest(1,ceil(count(*)/12.0)::int) as pages from area_counts) summary
    ), categories as (
      select name,count from area_counts order by name limit 12
        offset (select (area_page-1)*12 from area_bounds)
    )
    select bounds.*,area_bounds.*,(select count(*)::int from owned) as "all",
      coalesce((select jsonb_agg(categories order by name) from categories),'[]') as areas,
      coalesce((select jsonb_agg(detail order by name,id) from detail),'[]') as items
    from bounds cross join area_bounds
  `,[archived,searchTerm(q),area,pageNumber(requested),pageNumber(areaPage)])).rows[0]);
}
