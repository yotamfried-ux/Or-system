create or replace function or_private.workbook_data(p_kind text,p_filters jsonb,p_columns text[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  part int:=coalesce((p_filters->>'part')::int,1);
  ordering text:=coalesce(p_filters->>'sort','name');
  dataset jsonb;
  page jsonb;
  total bigint;
  parts int;
  report jsonb;
  n int;
  result jsonb:=jsonb_build_object('kind',p_kind,'filters',p_filters,'columns',p_columns);
begin
  perform or_private.validate_workbook(p_kind,p_filters,p_columns);
  if p_kind='customers' then
    -- If the whole business fits in one part, no second lookup is
    -- necessary. Test at most 501 relationships in the same snapshot.
    -- Use an allow-list so no contact fields enter the workbook JSON.
    if not exists(select 1 from public.coach_trainees offset 500 limit 1) then
      perform or_private.validate_roster_filters(p_filters);
      select count(*),coalesce(jsonb_agg(jsonb_build_object(
        'name',name,'status',status,'restricted',restricted,'tier',tier,
        'plan_title',plan_title,'plan_code',plan_code,'starts_on',starts_on,'ends_on',ends_on,
        'days_to_expiry',days_to_expiry,'remaining_sessions',remaining_sessions,
        'last_activity_at',last_activity_at,'joined_at',joined_at,'ended_at',ended_at)
        order by case when ordering='name' then name end collate "C" nulls last,
          case when ordering='last_activity' then last_activity_at end desc nulls last,
          case when ordering='remaining_sessions' then remaining_sessions end nulls last,
          case when ordering='expiry' then ends_on end nulls last,relationship_id),'[]')
        into total,dataset
        from or_private.roster_candidates(p_filters,null,null,or_private.today())
        where or_private.matches_roster_quick(p_filters->>'quick',attention,ending,not active);
    else
      page:=or_private.roster_window(p_filters,ordering,null,(part-1)*500,500,true);
      total:=(page->>'total')::bigint;
      select coalesce(jsonb_agg(x-array['email','phone','relationship_id','membership_id'] order by pos),'[]')
        into dataset from jsonb_array_elements(page->'rows') with ordinality as rows(x,pos);
    end if;
    result:=result||jsonb_build_object('rows',dataset,'total',total,'rowCount',jsonb_array_length(dataset));
    parts:=greatest(1,(total+499)/500);
  else
    report:=or_private.financial_slice((p_filters->>'from')::date,(p_filters->>'to')::date,p_filters->>'tier',500,
      jsonb_build_object('payments',part,'refunds',part,'outstanding',part,'by_plan',part));
    select greatest(1,(max(value::int)+499)/500),coalesce(sum(value::int),0),coalesce(sum(jsonb_array_length(report->key)),0)
      into parts,total,n from jsonb_each_text(report->'counts') where key=any(p_columns);
    if 'summary'=any(p_columns) then
      n:=n+4+7*(select count(*) from jsonb_object_keys(report->'by_currency'));
    end if;
    result:=result||jsonb_build_object('report',report,'total',total,'rowCount',n);
  end if;
  if part>parts then raise sqlstate '22023' using message='invalid_part'; end if;
  if parts>1 and not p_filters ? 'part' then raise sqlstate '22023' using message='export_requires_partition'; end if;
  return result||jsonb_build_object('parts',parts);
end $$;
