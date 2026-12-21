-- Only run against an initialized, isolated GitHub Actions PG15 fixture.
\set ON_ERROR_STOP on
set statement_timeout = '120s';
do $$
begin
  if current_database()<>'or_verify' or inet_server_addr() is distinct from inet '127.0.0.1'
     or current_setting('server_version_num')::int/10000<>15
     or not exists(select from scale_test.run where completed=trainees and trainees=2000 and tier='S1') then
    raise exception 'Requires complete S1 fixture';
  end if;
end $$;
create extension if not exists pgstattuple;
select pg_stat_force_next_flush();
select json_build_object('autovacuum',current_setting('autovacuum'),
  'vacuumScale',current_setting('autovacuum_vacuum_scale_factor'),
  'analyzeScale',current_setting('autovacuum_analyze_scale_factor'),
  'workMem',current_setting('work_mem'),'relations',count(*),
  'autoAnalyzes',sum(autoanalyze_count),'autoVacuums',sum(autovacuum_count))
from pg_stat_user_tables;
select json_build_object('relation',t.relname,'heapAndToast',pg_table_size(t.relid),
  'indexes',pg_indexes_size(t.relid),'liveEstimate',t.n_live_tup,
  'deadPct',round(st.dead_tuple_percent::numeric,2),'freePct',round(st.approx_free_percent::numeric,2),
  'indexName',idx.relname,'indexBytes',idx.bytes,'leafDensity',si.avg_leaf_density,
  'deletedPages',si.deleted_pages)
from (select * from pg_stat_user_tables where schemaname='public'
      order by pg_total_relation_size(relid) desc limit 6) t
cross join lateral pgstattuple_approx(t.relid::regclass) st
cross join lateral (select c.oid,c.relname,pg_relation_size(c.oid) bytes from pg_index i
  join pg_class c on c.oid=i.indexrelid join pg_am am on am.oid=c.relam
  where i.indrelid=t.relid and i.indisvalid and am.amname='btree'
  order by pg_relation_size(c.oid) desc limit 1) idx
cross join lateral pgstatindex(idx.oid::regclass) si;

-- Compare the backlog to an independent set and roll back all notices.
select pg_current_wal_insert_lsn() start_lsn, temp_bytes start_temp,
  temp_files start_files from pg_stat_database where datname=current_database()
\gset
\ir reminder-backlog.sql
select pg_stat_force_next_flush();
select json_build_object('walBytesDuringDrill',pg_wal_lsn_diff(pg_current_wal_insert_lsn(),:'start_lsn'::pg_lsn),
 'tempBytesDelta',temp_bytes-:start_temp,'tempFilesDelta',temp_files-:start_files,
 'remainingReminders',(select count(*) from public.notifications where kind like 'measurement_%'))
 from pg_stat_database where datname=current_database();
select json_build_object('phase','after rollback','bytes',table_len,'dead',dead_tuple_count,'freeBytes',free_space)
from pgstattuple('public.notifications');
vacuum (analyze) public.notifications;
select json_build_object('phase','after vacuum','bytes',table_len,'dead',dead_tuple_count,'freeBytes',free_space)
from pgstattuple('public.notifications');
do $$ begin
  if exists(select from public.notifications where kind like 'measurement_%') then
    raise exception 'Unexpected reminder after rollback';
  end if;
end $$;
