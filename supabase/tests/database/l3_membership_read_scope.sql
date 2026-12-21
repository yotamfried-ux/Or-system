-- Compare the complete ID sets returned by RLS with the independent actor
-- matrix and the old can_access predicate, including a non-current membership.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(10);
create temp table actors as select n,gen_random_uuid() uid,gen_random_uuid() sid
  from generate_series(1,6) n;
insert into auth.users(id,email) select uid,uid::text||'@example.invalid' from actors;
update profiles set role='coach' where id in(select uid from actors where n in(1,2));
insert into auth.sessions(id,user_id) select sid,uid from actors;
create temp table pairs as select x.*,gen_random_uuid() rel from
  (values (1,3,true),(1,4,true),(1,5,false),(2,5,true)) x(coach,trainee,active);
insert into coach_trainees(id,coach_id,trainee_id,active,closed_at)
  select p.rel,c.uid,t.uid,p.active,case when not p.active then now() end
  from pairs p join actors c on c.n=p.coach join actors t on t.n=p.trainee;
insert into memberships(relationship_id,starts_on,ends_on,initial_months,tier,status)
  select rel,current_date-91,current_date-1,3,'premium','expired' from pairs
  union all select rel,current_date-1,current_date+89,3,'basic','active' from pairs;
create temp table all_memberships as select id,relationship_id rid from memberships
  where relationship_id in(select rel from pairs);
grant select on actors,pairs,all_memberships to authenticated;
create function pg_temp.actor(n1 int,n2 int) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',a.uid,'session_id',s.sid,'role','authenticated')::text,true)
    from actors a,actors s where a.n=n1 and s.n=n2
$$;
create function pg_temp.verify_actor(person int) returns boolean language plpgsql as $$
declare actual uuid[]; expected uuid[]; previous uuid[];
begin
  perform pg_temp.actor(person,person);
  actual:=array(select id from public.memberships order by id);
  expected:=array(select id from all_memberships join pairs on rid=rel
                  where active and person in (coach,trainee) order by id);
  previous:=array(select id from all_memberships where or_private.can_access(rid) order by id);
  return actual=expected and actual=previous;
end $$;
grant execute on function pg_temp.actor(int,int),pg_temp.verify_actor(int) to authenticated;
set local role authenticated;
select ok(pg_temp.verify_actor(n),'membership visibility and historical rows for actor '||n) from generate_series(1,6)n;
do $$ begin perform pg_temp.actor(1,2); end $$;
select is((select count(*) from memberships),0::bigint,'mismatched session is not visible');
reset role;
update auth.sessions set not_after=now()-interval '1 minute' where id=(select sid from actors where n=1);
set local role authenticated;
do $$ begin perform pg_temp.actor(1,1); end $$;
select is((select count(*) from memberships),0::bigint,'expired session is not visible');
reset role;
update auth.users set banned_until=now()+interval '1 day' where id=(select uid from actors where n=2);
set local role authenticated;
do $$ begin perform pg_temp.actor(2,2); end $$;
select is((select count(*) from memberships),0::bigint,'banned user loses membership visibility');
reset role;
update coach_trainees set active=false,closed_at=now() where trainee_id=(select uid from actors where n=3);
set local role authenticated;
do $$ begin perform pg_temp.actor(3,3); end $$;
select is((select count(*) from memberships),0::bigint,'closed relationship no longer visible to trainee');
select * from finish();
rollback;
