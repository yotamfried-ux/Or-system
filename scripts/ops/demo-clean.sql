-- Empties the demo site of its invented people and their work, so only what real reviewers entered is left.
-- Keeps every other account, the coach, the plan catalog, the documents and the landing page. Never on production.
-- One transaction: anything unexpected stops it and nothing is removed.
\set ON_ERROR_STOP on
begin;
set local lock_timeout='15s';
do $$
declare
  t regclass; fk record; found_rows bigint; grew boolean; statement text; summary text;
begin
  if current_database() not in ('or_demo_db','or_verify') then raise exception 'Expected the demo database'; end if;
  if (select count(*) from auth.users u join public.profiles p on p.id=u.id where p.role='coach' and u.email='delivered+coach@resend.dev')<>1
    then raise exception 'The demo coach is missing'; end if;

  create temp table gone_people on commit drop as
    select id from auth.users where email like 'delivered+%@resend.dev' and email not in ('delivered+coach@resend.dev','delivered+tester-coach@resend.dev','delivered+tester-trainee@resend.dev');
  if exists(select from gone_people g join public.profiles p on p.id=g.id where p.role='coach') then raise exception 'An invented coach was added'; end if;
  create temp table gone_links on commit drop as select id from public.coach_trainees where trainee_id in (select id from gone_people);
  create temp table doomed(tab regclass, at tid, primary key(tab,at)) on commit drop;

  insert into doomed select 'auth.users'::regclass,ctid from auth.users where id in (select id from gone_people);
  insert into doomed select 'or_private.audit_events'::regclass,ctid from or_private.audit_events
    where actor_id in (select id from gone_people) or relationship_id in (select id from gone_links);
  insert into doomed select 'or_private.rate_windows'::regclass,ctid from or_private.rate_windows where actor_id in (select id from gone_people);
  insert into doomed select 'or_private.invitations'::regclass,ctid from or_private.invitations 
    where email_digest=extensions.digest('yael.invited@review.or.test','sha256');
  insert into doomed select 'public.landing_leads'::regclass,ctid from public.landing_leads where name='מיכל (פנייה לדוגמה)';
  -- What the coach was given to start with stays wherever a real trainee uses it.
  insert into doomed select 'public.group_sessions'::regclass,s.ctid from public.group_sessions s where s.label='קבוצת בוקר · כוח'
    and not exists(select from public.group_session_participants p where p.group_session_id=s.id and p.relationship_id not in (select id from gone_links));
  insert into doomed select 'public.programs'::regclass,p.ctid from public.programs p where p.name='כוח · גוף מלא'
    and not exists(select from public.program_assignments a where a.program_id=p.id and a.relationship_id not in (select id from gone_links));

  loop -- every row that belongs to a doomed row
    grew:=false;
    for fk in
      select c.conrelid::regclass child,c.confrelid::regclass parent,
        string_agg(format('c.%I=p.%I',ca.attname,pa.attname),' and ') as match
      from pg_constraint c cross join lateral unnest(c.conkey,c.confkey) k(ck,pk)
      join pg_attribute ca on ca.attrelid=c.conrelid and ca.attnum=k.ck
      join pg_attribute pa on pa.attrelid=c.confrelid and pa.attnum=k.pk
      where c.contype='f' and c.confdeltype<>'n' and c.confrelid in (select tab from doomed)
      group by c.oid,c.conrelid,c.confrelid
    loop
      execute format('insert into doomed select distinct %L::regclass,c.ctid from %s c join %s p on %s
        join doomed d on d.tab=%L::regclass and d.at=p.ctid on conflict do nothing',fk.child,fk.child,fk.parent,fk.match,fk.parent);
      get diagnostics found_rows=row_count;
      grew:=grew or found_rows>0;
    end loop;
    exit when not grew;
  end loop;

  -- An example exercise goes only when nothing that stays mentions it.
  insert into doomed select 'public.exercises'::regclass,e.ctid from public.exercises e where e.instructions like 'לדוגמה: %'
    and not exists(select from or_private.program_version_exercises x where x.exercise_id=e.id and ('or_private.program_version_exercises'::regclass,x.ctid) not in (select tab,at from doomed))
    and not exists(select from public.workout_items x where e.id in (x.exercise_id,x.prescribed_exercise_id) and ('public.workout_items'::regclass,x.ctid) not in (select tab,at from doomed))
    and not exists(select from public.trainee_bonuses x where x.exercise_id=e.id and ('public.trainee_bonuses'::regclass,x.ctid) not in (select tab,at from doomed))
    and not exists(select from public.chat_mentions x where x.exercise_id=e.id and ('public.chat_mentions'::regclass,x.ctid) not in (select tab,at from doomed));
  insert into doomed select 'public.exercise_alternatives'::regclass,x.ctid from public.exercise_alternatives x
    join public.exercises e on e.id in (x.exercise_id,x.alternative_id) join doomed d on d.tab='public.exercises'::regclass and d.at=e.ctid on conflict do nothing;
  insert into doomed select 'public.exercise_videos'::regclass,x.ctid from public.exercise_videos x
    join public.exercises e on e.id=x.exercise_id join doomed d on d.tab='public.exercises'::regclass and d.at=e.ctid on conflict do nothing;

  -- Nothing of a person who stays may be on the list.
  for t in select distinct d.tab from doomed d join pg_attribute a on a.attrelid=d.tab and a.attname='relationship_id' and not a.attisdropped loop
    execute format('select count(*) from %s x join doomed d on d.tab=%L::regclass and d.at=x.ctid
      where x.relationship_id is not null and x.relationship_id not in (select id from gone_links)',t,t) into found_rows;
    if found_rows>0 then raise exception 'Would remove % rows of a real trainee from %',found_rows,t; end if;
  end loop;
  select count(*) into found_rows from public.profiles p join doomed d on d.tab='public.profiles'::regclass and d.at=p.ctid where p.id not in (select id from gone_people);
  if found_rows>0 then raise exception 'Would remove a real account'; end if;

  select string_agg(format('%s %s',tab,n),', ' order by tab::text) into summary from (select tab,count(*) n from doomed group by tab) s;
  -- History is append-only for the application. The rows go together in one statement, so every reference is checked.
  for t in select distinct tab from doomed loop execute format('alter table %s disable trigger user',t); end loop;
  select 'with '||string_agg(format('d%s as (delete from %s where ctid in (select at from doomed where tab=%L::regclass))',row_number,tab,tab),', ')||' select 1'
    into statement from (select tab,row_number() over() from (select distinct tab from doomed) s) q;
  if statement is not null then execute statement; end if;
  set constraints all immediate;
  for t in select distinct tab from doomed loop execute format('alter table %s enable trigger user',t); end loop;
  if exists(select from auth.users where id in (select id from gone_people)) then raise exception 'Invented people remain'; end if;
  raise notice 'Removed: %',coalesce(summary,'nothing');
end $$;
commit;
select 'Accounts left: '||count(*)||' ('||count(*) filter (where p.role='trainee')||' trainees)' from auth.users u join public.profiles p on p.id=u.id;
