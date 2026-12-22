-- Run on the disposable S2 component fixture immediately after the owner
-- contact window migration. This entire comparison rolls back.
\set ON_ERROR_STOP on
begin;
set local jit=off;
set local statement_timeout='120s';
do $$ begin
 if current_database()<>'or_verify' or host(inet_server_addr())<>'127.0.0.1' or
    not exists(select from scale_test.run where completed=trainees and trainees=10000)
 then raise exception 'synthetic scale fixture required'; end if;
end $$;
-- Test the real owner authorization and projection. Synthetic session and
-- benchmark records disappear with this transaction, even on failure.
do $$
declare actor uuid:=(select coach from scale_test.run); sid uuid:=gen_random_uuid();
begin
  insert into auth.sessions(id,user_id,not_after) values(sid,actor,now()+interval '30 minutes');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','session_id',sid,'aal','aal1')::text,true);
end $$;
create temp table probes(kind text, ordering text, offs int, baseline jsonb, prior numeric, current_ms numeric);
insert into probes(kind,ordering,offs)
select k,s,o from unnest(array['contacts','owner','workbook']) k
  cross join unnest(array['name','expiry','last_activity','remaining_sessions']) s
  cross join unnest(array[0,5000,9500]) o;
create function pg_temp.measure(compare boolean) returns void language plpgsql as $$
declare r record; start_time timestamptz; payload jsonb; ms numeric;
begin
 for r in select ctid,* from probes loop
   start_time:=clock_timestamp();
   payload:=case r.kind
     when 'contacts' then public.owner_customers_v1('{"status":"active"}',r.ordering,r.offs,25)
     when 'owner' then or_private.roster_page('{"status":"active"}',r.ordering,r.offs,25,true)
     when 'workbook' then or_private.workbook_data('customers',jsonb_build_object('sort',r.ordering,'part',1+r.offs/500),array['name']) end;
   ms:=1000*extract(epoch from clock_timestamp()-start_time);
   if r.kind='workbook' and (payload->>'rowCount')::int<>500 then raise exception 'missing rows'; end if;
   if compare then
     if payload is distinct from r.baseline then raise exception 'mismatch % % %',r.kind,r.ordering,r.offs; end if;
     update probes set current_ms=ms where ctid=r.ctid;
   else
     update probes set prior=ms,baseline=payload where ctid=r.ctid;
   end if;
 end loop;
end $$;
select pg_temp.measure(false);
\ir ../../supabase/migrations/20261220081000_membership_read_scope.sql
\ir ../../supabase/migrations/20261220082500_filtered_roster_window.sql
\ir ../../supabase/migrations/20261220083000_single_part_workbook.sql
\ir ../../supabase/migrations/20261220130500_roster_attention_index.sql
set local statement_timeout='120s';
select pg_temp.measure(true);
-- The stock fixture has large inboxes but no urgent rows. Check positive
-- matches, duplicate alerts, recipients, inactive relationships and reads.
create temp table urgent as select id,coach_id,trainee_id from public.coach_trainees
  where active order by id limit 1000;
insert into public.notifications(recipient_id,relationship_id,kind,dedupe_key,urgency)
  select coach_id,id,kind,'test-'||kind,'urgent' from urgent
  cross join unnest(array['checkin_low_score','checkin_pain']) kind;
insert into public.notifications(recipient_id,relationship_id,kind,dedupe_key,urgency,read_at)
  select case when k='read' or not r.active then r.coach_id else r.trainee_id end,
    r.id,'pain_reported','test-'||k,'urgent',case when k='read' then now() end
  from public.coach_trainees r cross join unnest(array['read','other']) k;
do $$
declare page jsonb; start_time timestamptz;
begin
  start_time:=clock_timestamp();
  page:=or_private.roster_page('{"quick":"attention","query":""}','last_activity',999,25,true);
  if page->>'total' is distinct from '1000' or page->'counts'->>'attention' is distinct from '1000'
     or jsonb_array_length(page->'rows')<>25
     or exists(select from jsonb_array_elements(page->'rows') x
               where not exists(select from urgent where id=(x->>'relationship_id')::uuid)) then
    raise exception 'incorrect attention page';
  end if;
  raise notice 'Attention page with 1000 matches in % ms',1000*extract(epoch from clock_timestamp()-start_time);
end $$;
select kind,count(*),count(current_ms),
  percentile_disc(array[.5,.95,.99]) within group(order by prior),
  percentile_disc(array[.5,.95,.99]) within group(order by current_ms)
from probes group by kind order by kind;
rollback;
