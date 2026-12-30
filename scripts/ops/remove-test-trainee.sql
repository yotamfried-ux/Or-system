-- Removes the one test trainee of the live site with everything recorded under that account, so the same address can be
-- invited and join again (asked for by its owner on 2026-12-30). It names no address: it works only while the live site
-- has exactly one trainee, whose activation mail left on 2026-12-24 at 07:59 UTC. In any other state nothing is removed.
-- One transaction. Prints only how much was removed. A backup is taken before it (production-ops.yml).
\set ON_ERROR_STOP on
begin;
set local lock_timeout='15s';
do $$
declare
  person uuid; link uuid; address text; t regclass; fk record; found_rows bigint; grew boolean; statement text;
begin
  if (select count(*) from public.profiles where role='trainee')<>1 or (select count(*) from public.coach_trainees)<>1 then
    raise exception 'Expected exactly one trainee. Nothing was removed.'; end if;
  select r.trainee_id,r.id,lower(u.email) into person,link,address from public.coach_trainees r
    join auth.users u on u.id=r.trainee_id join public.profiles p on p.id=u.id and p.role='trainee'
    where r.active and exists(select from auth.email_outbox o where o.kind='activation' and lower(o.recipient_email)=lower(u.email)
      and o.created_at>='2026-12-24 07:59:00+00' and o.created_at<'2026-12-24 08:00:00+00')
    and exists(select from or_private.owner_grants g where g.profile_id=r.coach_id and g.revoked_at is null);
  if person is null then raise exception 'This is not the test trainee. Nothing was removed.'; end if;
  -- Files live outside the database and would be left without an owner.
  if exists(select from public.private_media where relationship_id=link) then raise exception 'The account holds files. Nothing was removed.'; end if;

  create temp table doomed(tab regclass, at tid, primary key(tab,at)) on commit drop;
  insert into doomed select 'auth.users'::regclass,ctid from auth.users where id=person;
  insert into doomed select 'or_private.audit_events'::regclass,ctid from or_private.audit_events where actor_id=person or relationship_id=link;
  insert into doomed select 'or_private.rate_windows'::regclass,ctid from or_private.rate_windows where actor_id=person;
  -- Every invitation to this address, so that the next one is the only one.
  insert into doomed select 'or_private.invitations'::regclass,ctid from or_private.invitations where email_digest=extensions.digest(address,'sha256');
  insert into doomed select 'auth.email_outbox'::regclass,ctid from auth.email_outbox where lower(recipient_email)=address;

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

  -- Nothing the coach made may be on the list: her account, programs, exercises, plans, documents, groups and landing page.
  select string_agg(distinct d.tab::text,', ') into statement from doomed d where d.tab::text in ('programs','public.programs','exercises','public.exercises',
    'plans','public.plans','content_versions','public.content_versions','group_sessions','public.group_sessions','landing_versions','public.landing_versions','or_private.owner_grants');
  if statement is not null then raise exception 'Would remove what the coach made (%). Nothing was removed.',statement; end if;
  if (select count(*) from doomed where tab='auth.users'::regclass)<>1 or (select count(*) from doomed where tab='public.profiles'::regclass)<>1
    then raise exception 'Would remove another account. Nothing was removed.'; end if;
  for t in select distinct d.tab from doomed d join pg_attribute a on a.attrelid=d.tab and a.attname='relationship_id' and not a.attisdropped loop
    execute format('select count(*) from %s x join doomed d on d.tab=%L::regclass and d.at=x.ctid where x.relationship_id is not null and x.relationship_id<>$1',t,t) into found_rows using link;
    if found_rows>0 then raise exception 'Would remove rows of another trainee. Nothing was removed.'; end if;
  end loop;

  select count(*) into found_rows from doomed;
  -- History is append-only for the application. The rows go together in one statement, so every reference is checked.
  for t in select distinct tab from doomed loop execute format('alter table %s disable trigger user',t); end loop;
  select 'with '||string_agg(format('d%s as (delete from %s where ctid in (select at from doomed where tab=%L::regclass))',row_number,tab,tab),', ')||' select 1'
    into statement from (select tab,row_number() over() from (select distinct tab from doomed) s) q;
  execute statement;
  set constraints all immediate;
  for t in select distinct tab from doomed loop execute format('alter table %s enable trigger user',t); end loop;
  if exists(select from auth.users where lower(email)=address) then raise exception 'The account remains'; end if;
  raise notice 'Removed the test trainee: % rows',found_rows;
end $$;
commit;
select 'Accounts left: '||count(*)||' ('||count(*) filter (where p.role='trainee')||' trainees)' from auth.users u join public.profiles p on p.id=u.id;
