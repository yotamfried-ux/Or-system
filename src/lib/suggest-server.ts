import { asUser } from "@/server/trainee";
import "server-only";
import { AREAS, detectSignals, suggestEdits, type Suggestion } from "./suggest";

/** Recent coach hints only. Full histories and unread alerts are independent. */
export async function workoutSuggestions(relationshipId:string, coachId:string):Promise<Suggestion[]> {
  return asUser(async client=>{
    type Report = { body:string; at:Date; source:"chat"|"pain_report" };
    const {rows}=await client.query<Report>(`
      (select body,created_at as at,'chat' as source from chat_messages
        where relationship_id=$1 and sender_id<>$2 and created_at>=now()-interval '14 days'
        order by created_at desc,id desc limit 60)
      union all
      (select notes,created_at as at,'pain_report' as source from pain_reports
        where relationship_id=$1 and created_at>=now()-interval '14 days'
        order by created_at desc,id desc limit 20)`,[relationshipId,coachId]);
    const signals=detectSignals(rows.map(row=>({...row,at:row.at.toISOString()})));
    if(!signals.length) return [];
    const categories=[...new Set(AREAS.filter(area=>signals.some(s=>s.area===area.area))
      .flatMap(area=>area.categories))];
    if(!categories.length) return suggestEdits(signals,[]);

    // A card can show only three alternatives. Select at most three active pairs
    // per relevant category without materializing the coach's exercise library.
    type Pair={id:string;name:string;category:string;alt_id:string;alt_name:string};
    const pairs=await client.query<Pair>(`
      select pair.* from unnest($1::text[]) as requested(category)
      cross join lateral (
        select e.id,e.name,e.category,a.id as alt_id,a.name as alt_name
        from exercises e join exercise_alternatives x on x.exercise_id=e.id
        join exercises a on a.id=x.alternative_id
        where e.archived_at is null and a.archived_at is null and e.category=requested.category
        order by e.name,e.id,a.name,a.id limit 3
      ) pair order by pair.name,pair.id,pair.alt_name,pair.alt_id`,[categories]);
    return suggestEdits(signals,pairs.rows.map(pair=>({
      id:pair.id,name:pair.name,category:pair.category,alternatives:[{id:pair.alt_id,name:pair.alt_name}],
    })));
  });
}
