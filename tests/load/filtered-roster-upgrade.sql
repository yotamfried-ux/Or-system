-- Apply inside a rollback on the local production-suite fixture, immediately
-- before 20261220082500. Never emit the data or store it outside the session.
\set ON_ERROR_STOP on
begin;
set local jit=off;
set local statement_timeout='120s';
do $$
declare actor uuid; sid uuid:=gen_random_uuid();
begin
  if current_database()<>'or_verify' or host(inet_server_addr()) is distinct from '127.0.0.1'
    or to_regprocedure('or_private.roster_window(jsonb,text,uuid,int,int,boolean)') is not null
    then raise exception 'expected isolated pre-upgrade fixture'; end if;
  select profile_id into strict actor from or_private.owner_grants;
  if (select count(*) from public.coach_trainees where coach_id=actor)<>500 then
    raise exception 'expected 500 production-suite relationships'; end if;
  insert into auth.sessions(id,user_id,not_after) values(sid,actor,now()+interval '30 minutes');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','session_id',sid,'aal','aal1')::text,true);
end $$;

create temp table probes (kind text, filters jsonb, ordering text, offs int, baseline jsonb, prior_ms numeric, current_ms numeric);
insert into probes
  select k,f,s,o,null,null,null
  from unnest(array['contacts','owner','coach']) k
  cross join unnest(array['name','expiry','last_activity','remaining_sessions']) s
  cross join unnest(array[0,493,500]) o
  cross join unnest(array['{"status":"active"}','{"query":"1"}','{"tier":"basic","quick":"ending"}',
    '{"quick":"inactive","query":""}','{"expiring_within_days":366}', '{"query":"%"}']::jsonb[]) f;
insert into probes(kind,filters,ordering,offs)
  select distinct 'count',filters,'name',0 from probes;
insert into probes(kind,filters,ordering,offs)
  select 'workbook','{"status":"active","part":1}',s,0
    from unnest(array['name','expiry','last_activity','remaining_sessions']) s cross join generate_series(1,10);
insert into probes(kind,filters,ordering,offs)
  select 'detail',jsonb_build_object('id',id),'name',0 from public.coach_trainees order by id limit 3;

create function pg_temp.measure(compare boolean) returns void language plpgsql as $$
declare r record; started timestamptz; actual jsonb; ms numeric;
begin
  for r in select ctid,* from probes loop
    started:=clock_timestamp();
    actual:=case r.kind
      when 'contacts' then public.owner_customers_v1(r.filters,r.ordering,r.offs,25)
      when 'count' then to_jsonb(public.owner_customers_count_v1(r.filters))
      when 'detail' then or_private.customer_detail((r.filters->>'id')::uuid)
      when 'workbook' then or_private.workbook_data('customers',r.filters||jsonb_build_object('sort',r.ordering),array['name'])
      else or_private.roster_page(r.filters,r.ordering,r.offs,25,r.kind='owner') end;
    ms:=1000*extract(epoch from clock_timestamp()-started);
    if compare then
      if actual is distinct from r.baseline then
        raise exception 'different result for % sort % offset %',r.kind,r.ordering,r.offs;
      end if;
      update probes set current_ms=ms where ctid=r.ctid;
    else
      update probes set prior_ms=ms,baseline=actual where ctid=r.ctid;
    end if;
  end loop;
end $$;
select pg_temp.measure(false);
-- Statistics can shift at 501 rows. Compare the two partitions to the
-- original 500-row scope plus one independently named, last-sorting row.
create temp table boundary as
  select or_private.workbook_data('customers','{"sort":"name","part":1}',array['name']) as original;

\ir ../../supabase/migrations/20261220082500_filtered_roster_window.sql
\ir ../../supabase/migrations/20261220083000_single_part_workbook.sql
select pg_temp.measure(true);
do $$
declare person uuid:=gen_random_uuid(); rel uuid:=gen_random_uuid(); first_page jsonb; last_page jsonb;
begin
  insert into auth.users(id,email) values(person,person::text||'@e2e.or.test');
  insert into public.coach_trainees(id,coach_id,trainee_id) values(rel,auth.uid(),person);
  insert into public.onboarding(relationship_id,full_name) values(rel,'תוספת אחרונה');
  first_page:=or_private.workbook_data('customers','{"sort":"name","part":1}',array['name']);
  last_page:=or_private.workbook_data('customers','{"sort":"name","part":2}',array['name']);
  if first_page->'rows' is distinct from (select original->'rows' from boundary)
     or not first_page @> '{"parts":2,"total":501,"rowCount":500}'
     or not last_page @> '{"parts":2,"total":501,"rowCount":1,"rows":[{"name":"תוספת אחרונה"}]}'
     or (last_page->'rows'->0) ?| array['email','phone','relationship_id','membership_id'] then
    raise exception 'invalid workbook boundary';
  end if;
  begin
    perform or_private.workbook_data('customers','{}',array['name']);
    raise exception 'implicit partition accepted';
  exception when sqlstate '22023' then
    if sqlerrm <> 'export_requires_partition' then raise; end if;
  end;
end $$;
select kind,count(*),count(current_ms),
  percentile_disc(array[.5,.95,.99]) within group(order by prior_ms),
  percentile_disc(array[.5,.95,.99]) within group(order by current_ms)
from probes group by kind order by kind;
rollback;
