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
create temp table results(iter int, prior numeric, proposed numeric);
do $$
declare i int; offs int; st timestamptz; baseline jsonb; candidate jsonb; old_ms numeric; new_ms numeric;
begin
  for i in 1..42 loop
    offs:=case when i=41 then 9999 when i=42 then 10000 else (i*237)%10000 end;
    if i%2=0 then
      st:=clock_timestamp();
      candidate:=public.owner_customers_v1('{}','name',offs,25);
      new_ms:=1000*extract(epoch from clock_timestamp()-st);
    end if;
    st:=clock_timestamp();
    baseline:=or_private.roster_by_name(null,null,offs,25,true);
    old_ms:=1000*extract(epoch from clock_timestamp()-st);
    if i%2=1 then
      st:=clock_timestamp();
      candidate:=public.owner_customers_v1('{}','name',offs,25);
      new_ms:=1000*extract(epoch from clock_timestamp()-st);
    end if;
    if baseline is distinct from candidate then raise exception 'output mismatch on page %',i; end if;
    insert into results values(i,old_ms,new_ms);
  end loop;
end $$;
select count(*),percentile_disc(array[.5,.95,.99]) within group(order by prior),
percentile_disc(array[.5,.95,.99]) within group(order by proposed) from results;
rollback;
