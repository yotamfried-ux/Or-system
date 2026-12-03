-- SEC04 catalog gate: invariants over every table and function, so a future
-- migration cannot silently weaken isolation.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(6);
select is_empty($$select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('public','or_private') and c.relkind='r' and not c.relrowsecurity$$,'every table has row level security enabled');
select is_empty($$select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','or_private') and p.prosecdef and not coalesce(array_to_string(p.proconfig,',') like '%search_path=%',false)$$,
  'every SECURITY DEFINER function pins search_path');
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
select * from finish();
rollback;
