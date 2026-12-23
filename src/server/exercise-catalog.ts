import "server-only";
import { asUser } from "./trainee";
import { demoNames } from "../lib/demos";
import type { Database } from "@/types/database";

type Row = Database["public"]["Tables"]["exercises"]["Row"] & {video: string | null};
type Result = {
  items: Row[];
  area_page: number;
  area_pages: number;
  areas: {name: string; count: number}[];
  coverage: Record<"total"|"missingEn"|"missingMuscles"|"missingEquipment"|"missingInstructions"|
    "missingCues"|"missingMistakes"|"missingVideo"|"missingAlts"|"anyMissing",number>;
  total: number;
  page: number;
};

// Keep wildcard characters literal in both the catalog and the program picker.
export function searchTerm(q: string) {
  return "%" + q.replace(/[!%_]/g, "!$&") + "%";
}
export const searchText = "(e.name || chr(10) || e.name_en || chr(10) || e.category || chr(10) || e.muscles)";

const pageNumber = (n: number) => Number.isSafeInteger(n) && n > 0 ? Math.min(n,2147483647) : 1;

export async function exerciseCatalog(q: string, area: string, archived: boolean, missing: boolean, requested: number, areaPage: number) {
  // One snapshot for totals, page clamping and detail. Keep large text and URLs
  // out of the coverage scan. Exact coverage is linear in this coach's catalog.
  return asUser(async db => (await db.query<Result>(`
    with flags as materialized (
      select e.id,e.category,
        btrim(name_en)='' as en, btrim(muscles)='' as muscle,
        cardinality(equipment)=0 and lower(btrim(category)) not in ('משקל גוף','ללא ציוד','bodyweight','body weight','no equipment') as gear,
        btrim(instructions)='' as how, btrim(key_points)='' as cues, btrim(common_mistakes)='' as mistakes,
        not links.has_video and not lower(regexp_replace(btrim(name_en),'\\s+',' ','g'))=any($7)
          and not lower(regexp_replace(btrim(name),'\\s+',' ','g'))=any($7) as video,
        not e.alternatives_na and not links.has_alternative as alts
      from public.exercises e
      join or_private.exercise_link_coverage($1) links on links.exercise_id=e.id
      where e.coach_id=(select auth.uid()) and (e.archived_at is not null)=$1
    ), coverage as (
      select jsonb_build_object(
        'total',count(*),'missingEn',count(*) filter(where en),'missingMuscles',count(*) filter(where muscle),
        'missingEquipment',count(*) filter(where gear),'missingInstructions',count(*) filter(where how),
        'missingCues',count(*) filter(where cues),'missingMistakes',count(*) filter(where mistakes),
        'missingVideo',count(*) filter(where video),'missingAlts',count(*) filter(where alts),
        'anyMissing',count(*) filter(where en or muscle or gear or how or cues or mistakes or video or alts)
      ) as counts from flags
    ), matching as materialized (
      select e.id,e.name from public.exercises e
      where e.coach_id=(select auth.uid()) and (e.archived_at is not null)=$1
        and ($2='%%' or ${searchText} ilike $2 escape '!')
        and ($3='' or e.category=$3)
        and (not $4 or e.id in (select id from flags where en or muscle or gear or how or cues or mistakes or video or alts))
    ), bounds as (
      select count(*)::int as total,least($5::int,greatest(1,ceil(count(*)/30.0)::int)) as page from matching
    ), selected as (
      select id from matching order by name,id limit 30 offset (select (page-1)*30 from bounds)
    ), detail as (
      select e.*, (select v.url from public.exercise_videos v where v.exercise_id=e.id
        and v.reviewed_at is not null and v.withdrawn_at is null order by v.reviewed_at desc,v.id limit 1) as video
      from selected s join public.exercises e on e.id=s.id
    ), area_counts as materialized (
      select category as name,count(*) as count from flags group by category
    ), area_bounds as (
      select least($6::int,pages) as area_page,pages as area_pages
      from (select greatest(1,ceil(count(*)/12.0)::int) as pages from area_counts) summary
    ), categories as (
      select name,count from area_counts order by name limit 12
        offset (select (area_page-1)*12 from area_bounds)
    )
    select bounds.*,area_bounds.*,coverage.counts as coverage,
      coalesce((select jsonb_agg(categories order by name) from categories),'[]') as areas,
      coalesce((select jsonb_agg(detail order by name,id) from detail),'[]') as items
    from bounds cross join area_bounds cross join coverage
  `,[archived,searchTerm(q),area,missing,pageNumber(requested),pageNumber(areaPage),demoNames])).rows[0]);
}
