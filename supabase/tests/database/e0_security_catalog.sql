-- SEC04 catalog gate: invariants over every table and function, so a future
-- migration cannot silently weaken isolation.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);
select is_empty($$select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('public','or_private') and c.relkind='r' and not c.relrowsecurity$$,'every table has row level security enabled');
select is_empty($$select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','or_private','auth') and p.prosecdef
    and not coalesce(p.proconfig @> array['search_path=""'],false)$$,
  'every SECURITY DEFINER function pins an empty search_path');
select results_eq($$select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','or_private') and has_function_privilege('anon', p.oid, 'EXECUTE') order by 1$$,
  $$values ('landing_page_v1()'),('published_content_v1(text,text)')$$,
  'anonymous callers can execute only the published legal documents reader and the live landing projection (LP01/LP08)');
select is_empty($$select n.nspname||'.'||c.relname||':'||pr from pg_class c join pg_namespace n on n.oid=c.relnamespace,
  unnest(array['INSERT','UPDATE','DELETE','TRUNCATE']) pr
  where n.nspname in ('public','or_private') and c.relkind='r' and has_table_privilege('authenticated', c.oid, pr)$$,
  'clients have no direct write privilege on any table (writes go through validated RPCs)');
select is_empty($$select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('public','or_private') and c.relkind in ('r','v','m') and has_table_privilege('anon', c.oid, 'SELECT')$$,
  'anonymous callers cannot read any table');
select is_empty($$select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname = 'or_private' and c.relkind in ('r','v','m') and has_table_privilege('authenticated', c.oid, 'SELECT')$$,
  'private schema tables are never directly readable by clients');
select is_empty($$select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
  where n.nspname in ('public','or_private','auth') and acl.grantee=0 and acl.privilege_type='EXECUTE'
    and not (n.nspname='auth' and p.proname in ('uid','role','jwt') and p.pronargs=0 and not p.prosecdef)$$,
  'no default PUBLIC execution except the three invoker-only claim helpers');
select is_empty($$select rolname from pg_roles where rolname in ('or_runtime','anon','authenticated','service_role','or_identity')
  and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or (rolname='or_runtime' and rolinherit))$$,
  'application roles have no administrative, RLS bypass or implicit runtime privileges');
select is_empty($$select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='auth' and c.relkind in ('r','v','m') and
    (has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') or
     has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))$$,
  'session roles cannot access identity tables directly');
select is_empty($$select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('auth','public','or_private') and c.relkind in ('r','v','m')
    and has_table_privilege('or_runtime',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')$$,
  'runtime must explicitly enter the intended transaction role');
select * from finish();
rollback;
