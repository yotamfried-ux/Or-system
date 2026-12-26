import { sql, type Account } from "./fixtures";

/** An active membership that began before the first of these workouts. */
export const member = (id: string, days = 100) => sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months)
  values('${id}','basic',or_private.today()-${days},or_private.today()+70,6)`);

/** Finished workouts without a program: `weeks` whole weeks before this one, two in each, and one today. The first exercise goes up by a kilogram a month, from 9 to 14 today. */
export function lifted(id: string, coach: Account, weeks: number, exercises = ["לחיצת חזה", "חתירה"]) {
  sql(`set session_replication_role=replica;
    create temp table w as select gen_random_uuid() cid,gen_random_uuid() sid,at from (
      select ((date_trunc('week',or_private.today()+1)-interval '1 day')::date-7*n+d+time '09:00') at time zone 'Asia/Jerusalem' at from generate_series(1,${weeks}) n cross join (values(1),(3)) x(d)
      union all select now()-interval '1 hour') t;
    create temp table ex as select gen_random_uuid() id,name,n::int from unnest(array[${exercises.map((e) => `'${e}'`).join(",")}]) with ordinality e(name,n);
    insert into exercises(id,coach_id,name,category) select id,'${coach.id}',name,'x' from ex;
    insert into calendar_workouts(id,relationship_id,scheduled_at,time_zone,state,kind) select cid,'${id}',at,'Asia/Jerusalem','completed','coach' from w;
    insert into workout_sessions(id,relationship_id,calendar_workout_id,state,started_at,finished_at) select sid,'${id}',cid,'completed',at,at+interval '40 minutes' from w;
    insert into workout_items(id,session_id,group_order,exercise_order,group_type,kind,prescribed_exercise_id,prescribed_display_name,prescribed_instructions,exercise_id,display_name,instructions)
      select gen_random_uuid(),sid,n,1,'regular','prescribed',ex.id,name,'',ex.id,name,'' from w,ex;
    insert into workout_sets(session_id,item_id,ordinal,prescribed_reps,rest_seconds,completed,reps,weight_kg)
      select i.session_id,i.id,1,10,60,true,10,case when w.at>now()-interval '2 hours' then 14 else 11-(extract(year from age(date_trunc('month',now()),date_trunc('month',w.at)))*12+extract(month from age(date_trunc('month',now()),date_trunc('month',w.at)))) end
      from workout_items i join w on w.sid=i.session_id;
    set session_replication_role=origin`);
}

/** Weighings and circumferences once a week, going back from `from` days ago. */
export const measuredWeekly = (id: string, count: number, from = 7) => sql(`insert into progress_metrics(relationship_id,measured_on,weight_kg,circumferences_cm)
  select '${id}',or_private.today()-${from}-7*n,64+n*0.25,jsonb_build_object('waist',72+n*0.5,'hips',96+n*0.25) from generate_series(0,${count - 1}) n`);
