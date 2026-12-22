-- Preserve the service-only ACL and the original eligibility count. Report the
-- actual number removed separately. This migration installs no retention policy.
create or replace function or_private.run_retention(p_dry_run boolean, p_limit integer)
returns jsonb language plpgsql security definer set search_path = '' set lock_timeout='2s' as $$
declare
  pol record;
  cutoff timestamptz;
  n bigint;
  removed integer;
  results jsonb := '{}'::jsonb;
  lim integer := least(greatest(coalesce(p_limit, 1000), 1), 10000);
begin
  -- An overlapping hold write must finish first or wait for this bounded run.
  -- A lock timeout aborts the transaction without reporting a successful cleanup.
  if not coalesce(p_dry_run,true) then
    lock table or_private.legal_holds in share mode;
    lock table or_private.retention_policies in share mode;
  end if;
  for pol in
    select distinct on (dataset) dataset, version, retain_days from or_private.retention_policies
    where approved_at is not null and approved_at <= now() order by dataset, version desc
  loop
    removed := 0;
    cutoff := now() - make_interval(days => pol.retain_days);
    if pol.dataset='notifications' then
      select count(*) into n from public.notifications x where x.created_at<cutoff and not exists (
          select 1 from or_private.legal_holds h
          where h.released_at is null and (h.profile_id=x.recipient_id or exists (
            select 1 from public.coach_trainees t where t.id=x.relationship_id
              and h.profile_id in (t.coach_id,t.trainee_id)
          )));
      if not coalesce(p_dry_run,true) then
        with batch as (
          select x.id from public.notifications x
          where x.created_at<cutoff and not exists (
          select 1 from or_private.legal_holds h
          where h.released_at is null and (h.profile_id=x.recipient_id or exists (
            select 1 from public.coach_trainees t where t.id=x.relationship_id
              and h.profile_id in (t.coach_id,t.trainee_id)
          )))
          order by x.created_at,x.id limit lim for update of x skip locked
        )
        delete from public.notifications target using batch where target.id=batch.id;
        get diagnostics removed = row_count;
      end if;
    elsif pol.dataset='export_jobs' then
      select count(*) into n from or_private.export_jobs x where x.created_at<cutoff and x.state<>'generating' and not exists (
          select 1 from or_private.legal_holds h
          where h.released_at is null and (h.profile_id=x.owner_id or exists (
            select 1 from public.privacy_requests r where r.id=x.privacy_request_id
              and r.requester_id=h.profile_id
          )));
      if not coalesce(p_dry_run,true) then
        with batch as (
          select x.id from or_private.export_jobs x
          where x.created_at<cutoff and x.state<>'generating' and not exists (
          select 1 from or_private.legal_holds h
          where h.released_at is null and (h.profile_id=x.owner_id or exists (
            select 1 from public.privacy_requests r where r.id=x.privacy_request_id
              and r.requester_id=h.profile_id
          )))
          order by x.created_at,x.id limit lim for update of x skip locked
        )
        delete from or_private.export_jobs target using batch where target.id=batch.id;
        get diagnostics removed = row_count;
      end if;
    elsif pol.dataset='pi_events' then
      select count(*) into n from or_private.pi_events x where x.recorded_at<cutoff and not exists (select 1 from or_private.legal_holds h where h.profile_id=x.subject_id and h.released_at is null);
      if not coalesce(p_dry_run,true) then
        with batch as (
          select x.id from or_private.pi_events x
          where x.recorded_at<cutoff and not exists (select 1 from or_private.legal_holds h where h.profile_id=x.subject_id and h.released_at is null)
          order by x.recorded_at,x.id limit lim for update of x skip locked
        )
        delete from or_private.pi_events target using batch where target.id=batch.id;
        get diagnostics removed = row_count;
      end if;
    elsif pol.dataset='rate_windows' then
      select count(*) into n from or_private.rate_windows x where x.window_start<cutoff and not exists (select 1 from or_private.legal_holds h where h.profile_id=x.actor_id and h.released_at is null);
      if not coalesce(p_dry_run,true) then
        with batch as (
          select x.ctid from or_private.rate_windows x
          where x.window_start<cutoff and not exists (select 1 from or_private.legal_holds h where h.profile_id=x.actor_id and h.released_at is null)
          order by x.window_start,x.ctid limit lim for update of x skip locked
        )
        delete from or_private.rate_windows target using batch where target.ctid=batch.ctid;
        get diagnostics removed = row_count;
      end if;
    else
      raise exception using errcode='22023',message='unknown_retention_dataset';
    end if;
    results := results || jsonb_build_object(pol.dataset, jsonb_build_object('policy_version', pol.version, 'rows', n, 'deleted', removed));
  end loop;
  insert into or_private.retention_runs(dry_run, results) values (coalesce(p_dry_run, true), results);
  return jsonb_build_object('dry_run', coalesce(p_dry_run, true), 'datasets', results);
end;
$$;
