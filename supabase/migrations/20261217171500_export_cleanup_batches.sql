-- Bound expiry and abandoned generation independently so neither queue can
-- starve the other. A concurrent generator or download keeps its row lock.
create index export_jobs_ready_expiry on or_private.export_jobs(expires_at,id)
  where state='ready';
create index export_jobs_generation_age on or_private.export_jobs(created_at,id)
  where state='generating';

create or replace function or_private.purge_exports()
returns integer language plpgsql security definer set search_path='' as $$
declare
  affected integer;
begin
  with expired as (
    select id from or_private.export_jobs
    where state='ready' and expires_at<=now()
    order by expires_at,id limit 50 for update skip locked
  ), abandoned as (
    select id from or_private.export_jobs
    where state='generating' and created_at<=now()-interval '10 minutes'
    order by created_at,id limit 50 for update skip locked
  ), due as (
    select id from expired union all select id from abandoned
  )
  update or_private.export_jobs j
  set state=case when j.state='ready' then 'expired' else 'failed' end,
      failure_code=case when j.state='generating' then 'generation_timeout' else j.failure_code end,
      file=null, token_digest=null, filters=j.filters-'query', finished_at=clock_timestamp()
  from due where j.id=due.id;
  get diagnostics affected=row_count;
  return affected;
end $$;
revoke all on function or_private.purge_exports() from public,anon,authenticated;
grant execute on function or_private.purge_exports() to service_role;
