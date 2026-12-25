-- Price list: plain save, start dates, and what a change reaches.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();
create function pg_temp.d(n int) returns date language sql stable as $$ select timezone('Asia/Jerusalem',now())::date+n $$;
create function pg_temp.price(title text, minor int, starts int, extra jsonb default '{}') returns jsonb language sql stable as $$
  select jsonb_build_object('title',title,'price_minor',minor,'price_basis','term','contract_months',3,'included',jsonb_build_array('ליווי בצ׳אט'),
    'available',true,'effective_from',(timezone('Asia/Jerusalem',now())::date+starts)::text)||extra $$;
insert into auth.users(id,email,email_confirmed_at) values
 ('a1000000-0000-4000-8000-000000000001','owner@example.test',now()),
 ('a1000000-0000-4000-8000-000000000002','coach@example.test',now()),
 ('a1000000-0000-4000-8000-000000000003','one@example.test',now()),
 ('a1000000-0000-4000-8000-000000000004','two@example.test',now());
update public.profiles set role='coach' where id in ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002');
insert into auth.sessions(id,user_id) select ('a2000000-0000-4000-8000-00000000000'||n)::uuid, ('a1000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,4) n;
insert into or_private.owner_grants(profile_id) values ('a1000000-0000-4000-8000-000000000001');
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('a3000000-0000-4000-8000-000000000003','a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000003'),
 ('a3000000-0000-4000-8000-000000000004','a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000004');
insert into public.plans(id,code,tier,title) values ('a4000000-0000-4000-8000-000000000001','live-basic','basic','Basic');
insert into public.plan_versions(id,plan_id,version,state,price_minor,contract_months,effective_from,change_reason,published_at,freeze_allowed,response_cadence,entitlements)
 values ('a5000000-0000-4000-8000-000000000001','a4000000-0000-4000-8000-000000000001',1,'published',30000,3,pg_temp.d(-30),'seed',now(),true,'תוך יום','{"legacy":1}');
insert into public.landing_versions(id,version,content,content_sha256,draft_revision,plans,published_by,published_at)
 select 'a9000000-0000-4000-8000-000000000001',900001, '{"plans":[{"code":"live-basic","show_price":true},{"code":"other","show_price":true}]}', repeat('0',64), 0, '[]', 'a1000000-0000-4000-8000-000000000001', now();
insert into public.landing_state(id,live_version_id) select 1,id from public.landing_versions where version=900001
 on conflict (id) do update set live_version_id=excluded.live_version_id;
create function pg_temp.actor(n int) returns void language sql as $$
  select set_config('request.jwt.claims',format('{"sub":"a1000000-0000-4000-8000-00000000000%s","session_id":"a2000000-0000-4000-8000-00000000000%s"}',n,n),true) $$;
create function pg_temp.save(id int, plan int, seen int, p jsonb) returns jsonb language sql as $$
  select or_private.save_price(('a5000000-0000-4000-8000-0000000000'||lpad(id::text,2,'0'))::uuid,('a4000000-0000-4000-8000-00000000000'||plan)::uuid,seen,p) $$;

grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.actor(2);
select throws_ok($$select or_private.price_list()$$,'42501','owner_required','another coach does not see the price list');
select throws_ok($$select pg_temp.save(10,1,1,pg_temp.price('x',1,0))$$,'42501','owner_required','another coach cannot change a price');
select throws_ok($$select or_private.withdraw_price('a5000000-0000-4000-8000-000000000001')$$,'42501','owner_required','nor withdraw one');
select pg_temp.actor(3);
select throws_ok($$select or_private.plan_offers()$$,'42501','coach_required','a trainee does not list offers');

select pg_temp.actor(1);
select lives_ok($$select start_membership_from_plan_v1('a3000000-0000-4000-8000-000000000003','a6000000-0000-4000-8000-000000000003','a5000000-0000-4000-8000-000000000001',pg_temp.d(0))$$,'someone joins at the old price');
select throws_ok($$select pg_temp.save(10,1,1,pg_temp.price('Basic',40000,-1))$$,'22023','no_retroactive_publication','a price cannot start in the past');
select throws_ok($$select pg_temp.save(10,1,1,pg_temp.price('Basic',40000,0,'{"session_count":5}'))$$,'22023','sessions_not_applicable','sessions belong to personal and group packages');
select throws_ok($$select pg_temp.save(10,1,1,pg_temp.price('Basic',40000,0,'{"price_basis":null}'))$$,'22023','invalid_plan_input','the price has to say what it covers');
select throws_ok($$select pg_temp.save(10,1,1,pg_temp.price('Basic',40000,0,'{"included":[" "]}'))$$,'22023','invalid_plan_input','an empty included line is refused');
select throws_ok($$select pg_temp.save(10,1,1,pg_temp.price('Basic',-4,0))$$,'22023','invalid_plan_input','a negative price is refused');
select throws_ok($$select pg_temp.save(10,1,7,pg_temp.price('Basic',40000,0))$$,'40001','stale_revision','a form opened before another save is refused');
select lives_ok($$select pg_temp.save(10,1,1,pg_temp.price('Basic חדש',40000,10))$$,'a price from a later date');
select lives_ok($$select pg_temp.save(10,1,1,pg_temp.price('Basic חדש',40000,10))$$,'pressing twice is one change');
select throws_ok($$select pg_temp.save(10,1,1,pg_temp.price('Basic חדש',41000,10))$$,'23505','plan_request_conflict','the same request cannot carry another price');
select is(or_private.price_list()->0->'now'->>'price_minor','30000','today the old price holds');
select is(or_private.price_list()->0->'next'->>'price_minor','40000','the scheduled price is shown');
select is(public.landing_page_v1()->'plans'->0->>'price_minor','30000','the public page keeps the price of today');
select is(jsonb_array_length(public.landing_page_v1()->'plans'),1,'an unknown code on the page stays hidden');
select is(jsonb_array_length(or_private.plan_offers()),2,'the offer list says when it changes');
select throws_ok($$select start_membership_from_plan_v1('a3000000-0000-4000-8000-000000000004','a6000000-0000-4000-8000-000000000004','a5000000-0000-4000-8000-000000000001',pg_temp.d(10))$$,'22023','plan_not_offered','a membership that starts after the change cannot use the old price');
select throws_ok($$select start_membership_from_plan_v1('a3000000-0000-4000-8000-000000000004','a6000000-0000-4000-8000-000000000004','a5000000-0000-4000-8000-000000000010',pg_temp.d(9))$$,'22023','plan_not_offered','nor the new price before it starts');
select lives_ok($$select pg_temp.save(11,1,2,pg_temp.price('Basic',45000,20))$$,'a new date replaces the scheduled change');
select is(or_private.price_list()->0->'next'->>'price_minor','45000','only the last scheduled change remains');
select is(jsonb_array_length(or_private.plan_offers()),2,'the replaced change never becomes an offer');
select lives_ok($$select or_private.withdraw_price('a5000000-0000-4000-8000-000000000011')$$,'a scheduled change can be called off');
select lives_ok($$select or_private.withdraw_price('a5000000-0000-4000-8000-000000000011')$$,'twice is the same');
select is(or_private.price_list()->0->'next','null'::jsonb,'nothing is scheduled');
select throws_ok($$select or_private.withdraw_price('a5000000-0000-4000-8000-000000000001')$$,'55000','price_already_started','a price in force is not withdrawn');
select lives_ok($$select pg_temp.save(12,1,3,pg_temp.price('Basic פלוס',47000,0))$$,'a price from today');
select is(public.landing_page_v1()->'plans'->0->>'price_minor','47000','it reaches the public page without publishing');
select is(public.landing_page_v1()->'plans'->0->>'title','Basic פלוס','with its name');
select is(public.landing_page_v1()->'plans'->0->'included','["ליווי בצ׳אט"]'::jsonb,'and what is included');
select is(or_private.price_list()->0->'now'->>'freeze_allowed','true','fields outside the form are carried');
select is(or_private.price_list()->0->'now'->'entitlements'->>'legacy','1','and earlier terms are not lost');
select throws_ok($$select start_membership_from_plan_v1('a3000000-0000-4000-8000-000000000004','a6000000-0000-4000-8000-000000000004','a5000000-0000-4000-8000-000000000001',pg_temp.d(0))$$,'22023','plan_not_offered','the replaced price is no longer offered');
select lives_ok($$select pg_temp.save(13,1,4,pg_temp.price('Basic פלוס',47000,0,'{"available":false}'))$$,'a package can stop being offered');
select is(public.landing_page_v1()->'plans','[]'::jsonb,'it leaves the public page and the old price does not return');
select throws_ok($$select start_membership_from_plan_v1('a3000000-0000-4000-8000-000000000004','a6000000-0000-4000-8000-000000000004','a5000000-0000-4000-8000-000000000012',pg_temp.d(0))$$,'22023','plan_not_offered','and cannot be opened');
select is((select o->'offer' from jsonb_array_elements(or_private.plan_offers()) o where o->>'plan_id'='a4000000-0000-4000-8000-000000000001'),'null'::jsonb,'the offer list says it is closed');
select lives_ok($$select pg_temp.save(20,2,null,pg_temp.price('אישי 8',90000,0,'{"tier":"personal","session_count":8}'))$$,'a new package');
select lives_ok($$select pg_temp.save(20,2,null,pg_temp.price('אישי 8',90000,0,'{"tier":"personal","session_count":8}'))$$,'created once');
select throws_ok($$select pg_temp.save(21,3,null,pg_temp.price('x',1,0))$$,'22023','invalid_plan_input','a new package needs a kind');
select lives_ok($$select start_membership_from_plan_v1('a3000000-0000-4000-8000-000000000004','a6000000-0000-4000-8000-000000000004','a5000000-0000-4000-8000-000000000020',pg_temp.d(0))$$,'and can be opened at once');
reset role;
select is((select row(price_minor,plan_version_id)::text from public.memberships where id='a6000000-0000-4000-8000-000000000003'),'(30000,a5000000-0000-4000-8000-000000000001)','what the trainee agreed to did not move');
select is((select plan_title from or_private.roster_candidates('{}',null,array['a3000000-0000-4000-8000-000000000003']::uuid[],or_private.today())),'Basic','nor its name');
select throws_ok($$update public.plan_versions set price_minor=1 where id='a5000000-0000-4000-8000-000000000012'$$,'55000','published_plan_immutable','a saved price is not edited in place');
select throws_ok($$update public.plan_versions set state='withdrawn' where id='a5000000-0000-4000-8000-000000000012'$$,'55000','published_plan_immutable','a price in force cannot be made to disappear');
select * from finish();
rollback;
