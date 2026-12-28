-- The new wording reaches a library that was installed earlier, and never replaces what the coach wrote.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();
insert into auth.users(id,email,email_confirmed_at) values ('c1000000-0000-4000-8000-000000000001','w1@example.test',now());
update public.profiles set role='coach' where id='c1000000-0000-4000-8000-000000000001';
select is(or_private.install_starter_exercises('c1000000-0000-4000-8000-000000000001'),121,'the whole library');
select is(or_private.install_starter_exercises('c1000000-0000-4000-8000-000000000001'),0,'once');
create function pg_temp.words(en text) returns text language sql as $$
  select concat_ws('|',name,array_to_string(equipment,', '),instructions,key_points,common_mistakes) from public.exercises where coach_id='c1000000-0000-4000-8000-000000000001' and name_en=en $$;
select is((select count(*)::int from public.exercises where coach_id='c1000000-0000-4000-8000-000000000001' and instructions ~ 'דוחפים את הרצפה|ברכיים רכות'),0,'without the literal translations');
select is((select count(distinct name)::int from public.exercises where coach_id='c1000000-0000-4000-8000-000000000001'),121,'every name is its own');
select matches(pg_temp.words('Goblet Squat'),'^סקוואט גובלט\|','in the new wording');
select * from finish();
rollback;
