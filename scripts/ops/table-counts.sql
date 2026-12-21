-- Aggregate row counts per application table, in one read-only snapshot.
\set ON_ERROR_STOP on
begin isolation level repeatable read read only;
select format('select %L, count(*) from %I.%I', schemaname||'.'||tablename, schemaname, tablename)
from pg_tables where schemaname in ('public','auth','or_private') order by 1 \gexec
commit;
