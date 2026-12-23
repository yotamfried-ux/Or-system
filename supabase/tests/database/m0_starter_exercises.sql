begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

insert into auth.users(id,email) values
 ('a7000000-0000-4000-8000-000000000001','starter-coach@example.invalid'),
 ('a7000000-0000-4000-8000-000000000002','starter-trainee@example.invalid');
update public.profiles set role='coach' where id='a7000000-0000-4000-8000-000000000001';
insert into public.exercises(id,coach_id,name,category,instructions) values
 ('a7000000-0000-4000-8001-000000000001','a7000000-0000-4000-8000-000000000001','סקוואט גביע','רגליים','הנוסח של המאמנת');

select is(or_private.install_starter_exercises('a7000000-0000-4000-8000-000000000001'),120,'adds every exercise the coach does not have');
select is((select instructions from public.exercises where id='a7000000-0000-4000-8001-000000000001'),'הנוסח של המאמנת','her own text stays');
select is((select count(*)::int from public.exercises where coach_id='a7000000-0000-4000-8000-000000000001' and name='סקוואט גביע'),1,'no duplicate of her exercise');
select is(or_private.install_starter_exercises('a7000000-0000-4000-8000-000000000001'),0,'a second run adds nothing');
select is((select count(*)::int from public.exercises where notes like 'מאגר פתיחה%' and (btrim(name_en)='' or btrim(muscles)=''
  or cardinality(equipment)=0 or char_length(instructions)<60 or key_points not like '%·%' or common_mistakes not like '%·%')),0,'every exercise is complete');
select is((select count(*)::int from (select 1 from public.exercises where coach_id='a7000000-0000-4000-8000-000000000001' group by lower(name_en),name having count(*)>1) d),0,'names are unique');
select throws_ok($$select or_private.install_starter_exercises('a7000000-0000-4000-8000-000000000002')$$,'PT404','coach_not_found','only a coach has a library');
select ok(not has_function_privilege('authenticated','or_private.install_starter_exercises(uuid)','execute'),'accounts cannot call it');
select * from finish();
rollback;
