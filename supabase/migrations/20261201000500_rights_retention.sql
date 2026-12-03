-- E04 privacy rights requests (L06), E05 retention engine (L07), E06 audit of
-- sensitive owner reads (L09). No SLA, retention period or deletion rule is
-- invented: without an approved policy nothing is deleted (O07/O08).

-- --------------------------------------------------------------- E04
create table public.privacy_requests (
  id uuid primary key,
  requester_id uuid not null references public.profiles(id),
  kind text not null check (kind in ('access','export','correction','deletion','restriction','objection')),
  details text check (char_length(details) <= 2000),
  state text not null default 'submitted' check (state in ('submitted','in_review','approved','rejected','fulfilled','withdrawn')),
  decision_reason text check (char_length(btrim(decision_reason)) between 3 and 1000),
  legal_hold boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id),
  fulfilled_at timestamptz,
  check (state not in ('approved','rejected') or (decided_at is not null and decision_reason is not null))
);
create index privacy_requests_requester on public.privacy_requests(requester_id, created_at desc);
create index privacy_requests_open on public.privacy_requests(created_at) where state in ('submitted','in_review');

-- Intake depends only on a live session: no consent, membership or open
-- relationship is required, so rights stay reachable after refusal or closure.
create function or_private.submit_privacy_request(p_id uuid, p_kind text, p_details text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.privacy_requests;
begin
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  select * into r from public.privacy_requests where id = p_id;
  if found then
    if r.requester_id <> auth.uid() or r.kind <> p_kind then
      raise exception using errcode = '23505', message = 'privacy_request_conflict';
    end if;
    return jsonb_build_object('id', r.id, 'kind', r.kind, 'state', r.state, 'created_at', r.created_at);
  end if;
  if p_id is null or p_kind is null or p_kind not in ('access','export','correction','deletion','restriction','objection')
    or char_length(coalesce(p_details,'')) > 2000 then
    raise exception using errcode = '22023', message = 'invalid_privacy_request';
  end if;
  perform or_private.consume_rate('privacy_request', 5);
  insert into public.privacy_requests(id, requester_id, kind, details) values (p_id, auth.uid(), p_kind, p_details) returning * into r;
  perform or_private.audit_details(auth.uid(), 'privacy_request_submitted', p_id, jsonb_build_object('kind', p_kind));
  insert into public.notifications(recipient_id, relationship_id, kind, dedupe_key, urgency)
    select g.profile_id, ct.id, 'privacy_request', p_id::text, 'attention'
    from or_private.owner_grants g
    join lateral (select c.id from public.coach_trainees c where c.trainee_id = auth.uid() and g.profile_id in (c.coach_id)
      order by c.active desc, c.created_at desc limit 1) ct on true
    where g.revoked_at is null
    on conflict do nothing;
  return jsonb_build_object('id', r.id, 'kind', r.kind, 'state', r.state, 'created_at', r.created_at);
end;
$$;

create function or_private.my_privacy_requests()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'state', r.state,
      'decision_reason', r.decision_reason, 'created_at', r.created_at, 'decided_at', r.decided_at, 'fulfilled_at', r.fulfilled_at)
      order by r.created_at desc)
    from public.privacy_requests r where r.requester_id = auth.uid()), '[]'::jsonb);
end;
$$;

create function or_private.withdraw_privacy_request(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.privacy_requests;
begin
  update public.privacy_requests set state = 'withdrawn'
    where id = p_id and requester_id = auth.uid() and state in ('submitted','in_review') and or_private.has_live_session()
    returning * into r;
  if not found then
    select * into r from public.privacy_requests where id = p_id and requester_id = auth.uid();
    if not found then raise exception using errcode = '42501', message = 'privacy_request_unavailable'; end if;
  end if;
  return jsonb_build_object('id', r.id, 'state', r.state);
end;
$$;

-- Owner (business controller) queue and decisions. Decisions need step-up.
create function or_private.privacy_request_queue(p_open_only boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  -- Request text can contain sensitive data the requester typed: step-up required.
  perform or_private.require_owner(true);
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'requester_id', r.requester_id,
      'requester_name', (select coalesce(o.full_name, p.display_name) from public.profiles p
        left join public.coach_trainees c on c.trainee_id = p.id left join public.onboarding o on o.relationship_id = c.id
        where p.id = r.requester_id order by c.created_at desc limit 1),
      'kind', r.kind, 'details', r.details, 'state', r.state, 'legal_hold', r.legal_hold, 'created_at', r.created_at,
      'decided_at', r.decided_at, 'decision_reason', r.decision_reason) order by r.created_at)
    from public.privacy_requests r where not coalesce(p_open_only, true) or r.state in ('submitted','in_review')), '[]'::jsonb);
end;
$$;

create function or_private.decide_privacy_request(p_id uuid, p_decision text, p_reason text, p_legal_hold boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.privacy_requests;
  target text;
begin
  perform or_private.require_owner(true);
  if p_decision not in ('in_review','approved','rejected','fulfilled') then
    raise exception using errcode = '22023', message = 'invalid_decision';
  end if;
  select * into r from public.privacy_requests where id = p_id for update;
  if not found then raise exception using errcode = '42501', message = 'privacy_request_unavailable'; end if;
  if r.requester_id = auth.uid() then
    raise exception using errcode = '42501', message = 'conflict_of_interest';
  end if;
  if coalesce(p_legal_hold, false) and not r.legal_hold then
    update public.privacy_requests set legal_hold = true where id = p_id returning * into r;
    insert into or_private.legal_holds(id, profile_id, reason, source_request_id)
      values (gen_random_uuid(), r.requester_id, 'privacy_request', r.id) on conflict do nothing;
    perform or_private.audit_details(auth.uid(), 'legal_hold_placed', p_id, jsonb_build_object('kind', r.kind));
  end if;
  if r.state = p_decision then return jsonb_build_object('id', r.id, 'state', r.state); end if;
  target := p_decision;
  if not ((r.state = 'submitted' and target in ('in_review','approved','rejected'))
      or (r.state = 'in_review' and target in ('approved','rejected'))
      or (r.state = 'approved' and target = 'fulfilled')) then
    raise exception using errcode = '55000', message = 'invalid_transition';
  end if;
  if target in ('approved','rejected') and (p_reason is null or char_length(btrim(p_reason)) < 3) then
    raise exception using errcode = '22023', message = 'decision_reason_required';
  end if;
  update public.privacy_requests set state = target,
    decision_reason = case when target in ('approved','rejected') then btrim(p_reason) else decision_reason end,
    legal_hold = coalesce(p_legal_hold, legal_hold),
    decided_at = case when target in ('approved','rejected') then clock_timestamp() else decided_at end,
    decided_by = case when target in ('approved','rejected') then auth.uid() else decided_by end,
    fulfilled_at = case when target = 'fulfilled' then clock_timestamp() else fulfilled_at end
  where id = p_id returning * into r;
  perform or_private.audit_details(auth.uid(), 'privacy_request_' || target, p_id, jsonb_build_object('kind', r.kind, 'legal_hold', r.legal_hold));
  return jsonb_build_object('id', r.id, 'state', r.state);
end;
$$;

create function or_private.release_legal_hold(p_request_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  perform or_private.require_owner(true);
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception using errcode = '22023', message = 'decision_reason_required';
  end if;
  update or_private.legal_holds set released_at = clock_timestamp() where source_request_id = p_request_id and released_at is null;
  get diagnostics n = row_count;
  update public.privacy_requests set legal_hold = false where id = p_request_id;
  if n > 0 then perform or_private.audit_details(auth.uid(), 'legal_hold_released', p_request_id, '{}'::jsonb); end if;
  return jsonb_build_object('request_id', p_request_id, 'released', n);
end;
$$;

-- --------------------------------------------------------------- E05
create table or_private.legal_holds (
  id uuid primary key,
  profile_id uuid not null references public.profiles(id),
  reason text not null check (char_length(reason) between 3 and 200),
  source_request_id uuid references public.privacy_requests(id),
  created_at timestamptz not null default clock_timestamp(),
  released_at timestamptz,
  unique (profile_id, source_request_id)
);

-- Datasets the engine knows how to purge safely. A policy is a reviewed
-- decision (owner + counsel, O08); none ships approved.
create table or_private.retention_policies (
  -- audit_events is deliberately excluded: audit evidence retention is a separate legal decision.
  dataset text not null check (dataset in ('notifications','export_jobs','rate_windows')),
  version integer not null check (version > 0),
  retain_days integer not null check (retain_days between 1 and 3650),
  basis text not null check (char_length(basis) between 3 and 500),
  approved_at timestamptz,
  primary key (dataset, version)
);

create table or_private.retention_runs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default clock_timestamp(),
  dry_run boolean not null,
  results jsonb not null
);

create function or_private.run_retention(p_dry_run boolean, p_limit integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pol record;
  cutoff timestamptz;
  n integer;
  results jsonb := '{}'::jsonb;
  lim integer := least(greatest(coalesce(p_limit, 1000), 1), 10000);
begin
  for pol in
    select distinct on (dataset) dataset, version, retain_days from or_private.retention_policies
    where approved_at is not null and approved_at <= now() order by dataset, version desc
  loop
    cutoff := now() - make_interval(days => pol.retain_days);
    if pol.dataset = 'notifications' then
      select count(*) into n from (select 1 from public.notifications x where x.created_at < cutoff
        and not exists (select 1 from or_private.legal_holds h where h.profile_id = x.recipient_id and h.released_at is null)) q;
      if not p_dry_run then
        delete from public.notifications where id in (select x.id from public.notifications x where x.created_at < cutoff
          and not exists (select 1 from or_private.legal_holds h where h.profile_id = x.recipient_id and h.released_at is null) limit lim);
      end if;
    elsif pol.dataset = 'export_jobs' then
      select count(*) into n from (select 1 from or_private.export_jobs x where x.created_at < cutoff and x.state <> 'generating'
        and not exists (select 1 from or_private.legal_holds h where h.profile_id = x.owner_id and h.released_at is null)) q;
      if not p_dry_run then
        delete from or_private.export_jobs where id in (select x.id from or_private.export_jobs x where x.created_at < cutoff and x.state <> 'generating'
          and not exists (select 1 from or_private.legal_holds h where h.profile_id = x.owner_id and h.released_at is null) limit lim);
      end if;
    elsif pol.dataset = 'pi_events' then
      select count(*) into n from or_private.pi_events x where x.recorded_at < cutoff;
      if not p_dry_run then
        delete from or_private.pi_events where id in (select x.id from or_private.pi_events x where x.recorded_at < cutoff limit lim);
      end if;
    elsif pol.dataset = 'rate_windows' then
      select count(*) into n from (select 1 from or_private.rate_windows x where x.window_start < cutoff) q;
      if not p_dry_run then
        delete from or_private.rate_windows where ctid in (select x.ctid from or_private.rate_windows x where x.window_start < cutoff limit lim);
      end if;
    end if;
    results := results || jsonb_build_object(pol.dataset, jsonb_build_object('policy_version', pol.version, 'rows', n));
  end loop;
  insert into or_private.retention_runs(dry_run, results) values (coalesce(p_dry_run, true), results);
  return jsonb_build_object('dry_run', coalesce(p_dry_run, true), 'datasets', results);
end;
$$;

-- --------------------------------------------------------------- E06
-- Owner customer detail is a sensitive read (contact + financial): audit each view.
alter function or_private.customer_detail(uuid) volatile;
alter function public.owner_customer_detail_v1(uuid) volatile;

-- The audit row is written inside the definer read itself, so it cannot be skipped or forged.
create or replace function public.owner_customer_detail_v1(p_relationship_id uuid)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
begin
  return or_private.customer_detail_audited(p_relationship_id);
end;
$$;
create function or_private.customer_detail_audited(p_relationship_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
begin
  result := or_private.customer_detail(p_relationship_id);
  insert into or_private.audit_events(actor_id, action, relationship_id, subject_id)
    values (auth.uid(), 'customer_detail_viewed', p_relationship_id, p_relationship_id);
  return result;
end;
$$;

-- -------------------------------------------------------------- wrappers
create function public.submit_privacy_request_v1(p_id uuid, p_kind text, p_details text default null)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.submit_privacy_request(p_id,p_kind,p_details) $$;
create function public.my_privacy_requests_v1()
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.my_privacy_requests() $$;
create function public.withdraw_privacy_request_v1(p_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.withdraw_privacy_request(p_id) $$;
create function public.privacy_request_queue_v1(p_open_only boolean default true)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.privacy_request_queue(p_open_only) $$;
create function public.decide_privacy_request_v1(p_id uuid, p_decision text, p_reason text default null, p_legal_hold boolean default null)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.decide_privacy_request(p_id,p_decision,p_reason,p_legal_hold) $$;
create function public.release_legal_hold_v1(p_request_id uuid, p_reason text)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.release_legal_hold(p_request_id,p_reason) $$;
create function public.run_retention_v1(p_dry_run boolean default true, p_limit integer default 1000)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.run_retention(p_dry_run,p_limit) $$;

alter table public.privacy_requests enable row level security;
alter table or_private.legal_holds enable row level security;
alter table or_private.retention_policies enable row level security;
alter table or_private.retention_runs enable row level security;
revoke all on public.privacy_requests, or_private.legal_holds, or_private.retention_policies, or_private.retention_runs
  from public, anon, authenticated;

revoke all on function or_private.run_retention(boolean,integer), public.run_retention_v1(boolean,integer)
  from public, anon, authenticated, service_role;
grant execute on function or_private.run_retention(boolean,integer), public.run_retention_v1(boolean,integer) to service_role;
grant execute on function
  or_private.submit_privacy_request(uuid,text,text), or_private.my_privacy_requests(), or_private.withdraw_privacy_request(uuid),
  or_private.privacy_request_queue(boolean), or_private.decide_privacy_request(uuid,text,text,boolean),
  or_private.customer_detail_audited(uuid), or_private.release_legal_hold(uuid,text),
  public.submit_privacy_request_v1(uuid,text,text), public.my_privacy_requests_v1(), public.withdraw_privacy_request_v1(uuid),
  public.privacy_request_queue_v1(boolean), public.decide_privacy_request_v1(uuid,text,text,boolean),
  public.release_legal_hold_v1(uuid,text)
to authenticated;

alter table or_private.job_runs drop constraint job_runs_job_check;
alter table or_private.job_runs add constraint job_runs_job_check
  check (job in ('membership','engagement','media_deletion','export_purge','retention'));
