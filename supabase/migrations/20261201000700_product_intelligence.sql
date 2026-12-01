-- A01–A04, A06, A07 (database side), A09 controls, B10. Adopts the EOS Product
-- Intelligence event vocabulary and aggregate-report v1 contract
-- (Engineering-OS templates/analytics-platform/product-intelligence). Default
-- off: no local optional measurement and no export until O17 approval. Only
-- aggregate, k-suppressed rows can ever be queued; no identifiers, monetary
-- amounts, health or free text.

insert into or_private.processing_purposes(code, category, channel, active, description) values
  ('local_measurement','optional',null,false,'Optional first-party UX measurement (A02, O17)')
on conflict (code) do nothing;

-- --------------------------------------------------------- A01 registry
create table or_private.pi_event_types (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,48}$'),
  domain text not null check (domain in ('ux','activation','acquisition','reliability')),
  source text not null check (source in ('client','server')),
  -- property name -> allowed values (array) or bucket/integer rule
  properties jsonb not null default '{}'::jsonb check (jsonb_typeof(properties) = 'object')
);
insert into or_private.pi_event_types(code, domain, source, properties) values
  ('task_started','ux','client','{"task_code":["log_set","complete_workout","submit_checkin","record_metrics","book_session","send_message"],"device_class":["mobile","tablet","desktop"]}'),
  ('task_completed','ux','client','{"task_code":["log_set","complete_workout","submit_checkin","record_metrics","book_session","send_message"],"device_class":["mobile","tablet","desktop"],"duration_bucket":["lt_10s","10_30s","30_120s","gt_120s"]}'),
  ('task_failed','ux','client','{"task_code":["log_set","complete_workout","submit_checkin","record_metrics","book_session","send_message"],"device_class":["mobile","tablet","desktop"],"error_category":["validation","network","permission","conflict","unknown"]}'),
  ('first_click','ux','client','{"task_code":["log_set","complete_workout","submit_checkin","record_metrics","book_session","send_message"],"correct":["yes","no"]}');
alter table or_private.pi_event_types enable row level security;

-- ------------------------------------------------- A02/A09 owner controls
create table or_private.pi_settings (
  id boolean primary key default true check (id),
  local_measurement_enabled boolean not null default false,
  research_export_enabled boolean not null default false,
  installation_code text check (installation_code ~ '^[a-z0-9-]{1,48}$'),
  release_group text not null default 'v1' check (release_group ~ '^[a-z0-9.-]{1,32}$'),
  k_threshold integer not null default 20 check (k_threshold >= 20),
  approved_metrics text[] not null default '{}' check (approved_metrics <@ array['paid_conversion','renewal_rate','churn_rate','refund_rate','task_success']),
  export_approved_at timestamptz,     -- operator, after O17 and anonymity review
  measurement_approved_at timestamptz, -- operator, after O17/O12 review
  updated_at timestamptz not null default now()
);
insert into or_private.pi_settings default values;
alter table or_private.pi_settings enable row level security;

create function or_private.pi_controls()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s or_private.pi_settings;
begin
  perform or_private.require_owner(false);
  select * into s from or_private.pi_settings;
  return jsonb_build_object(
    'local_measurement_enabled', s.local_measurement_enabled, 'measurement_approved', s.measurement_approved_at is not null,
    'research_export_enabled', s.research_export_enabled, 'export_approved', s.export_approved_at is not null,
    'installation_code', s.installation_code, 'release_group', s.release_group, 'k_threshold', s.k_threshold,
    'approved_metrics', to_jsonb(s.approved_metrics),
    'consent_coverage', jsonb_build_object(
      'local_measurement', (select count(distinct c.profile_id) from public.purpose_consents c
        where c.purpose = 'local_measurement' and or_private.current_consent(c.profile_id, 'local_measurement') = 'granted')),
    'queue', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'window_start', r.window_start, 'window_end', r.window_end,
        'state', r.state, 'rows', jsonb_array_length(r.body->'rows'), 'suppressed', r.suppressed, 'sent_at', r.sent_at,
        'receiver_code', r.receiver_code) order by r.window_start desc), '[]'::jsonb)
      from (select * from or_private.pi_reports order by window_start desc limit 24) r));
end;
$$;

-- Turning anything ON requires the operator approval; turning OFF is always allowed
-- and revokes queued exports immediately.
create function or_private.set_pi_controls(p_local_measurement boolean, p_research_export boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s or_private.pi_settings;
begin
  perform or_private.require_owner(true);
  select * into s from or_private.pi_settings for update;
  if coalesce(p_local_measurement, false) and s.measurement_approved_at is null then
    raise exception using errcode = '22023', message = 'measurement_not_approved';
  end if;
  if coalesce(p_research_export, false) and (s.export_approved_at is null or s.installation_code is null
      or cardinality(s.approved_metrics) = 0) then
    raise exception using errcode = '22023', message = 'export_not_approved';
  end if;
  update or_private.pi_settings set local_measurement_enabled = coalesce(p_local_measurement, local_measurement_enabled),
    research_export_enabled = coalesce(p_research_export, research_export_enabled), updated_at = now();
  if p_research_export is false then
    update or_private.pi_reports set state = 'cancelled' where state = 'queued';
  end if;
  perform or_private.audit_details(auth.uid(), 'pi_controls_changed', null, jsonb_build_object(
    'local_measurement', p_local_measurement, 'research_export', p_research_export));
  return or_private.pi_controls();
end;
$$;

-- --------------------------------------------------- A03 local events
create table or_private.pi_events (
  id uuid primary key,
  event_type text not null references or_private.pi_event_types(code),
  subject_id uuid not null references public.profiles(id) on delete cascade,
  props jsonb not null check (jsonb_typeof(props) = 'object' and pg_column_size(props) <= 1024),
  recorded_at timestamptz not null default clock_timestamp()
);
create index pi_events_type_time on or_private.pi_events(event_type, recorded_at);
alter table or_private.pi_events enable row level security;

-- Client UX events: only when local measurement is enabled AND the user opted in.
-- Unknown events, properties or values are rejected, never silently stored.
create function or_private.record_ux_event(p_id uuid, p_event_type text, p_props jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t or_private.pi_event_types;
  k text;
begin
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  if not (select local_measurement_enabled and measurement_approved_at is not null from or_private.pi_settings)
    or or_private.current_consent(auth.uid(), 'local_measurement') <> 'granted' then
    return jsonb_build_object('recorded', false, 'reason', 'measurement_off');
  end if;
  select * into t from or_private.pi_event_types where code = p_event_type and source = 'client';
  if not found or p_props is null or jsonb_typeof(p_props) <> 'object' then
    raise exception using errcode = '22023', message = 'unknown_event';
  end if;
  for k in select jsonb_object_keys(p_props) loop
    if not (t.properties ? k) or jsonb_typeof(p_props->k) <> 'string' or not (t.properties->k ? (p_props->>k)) then
      raise exception using errcode = '22023', message = 'invalid_event_property';
    end if;
  end loop;
  perform or_private.consume_rate('ux_event', 120);
  insert into or_private.pi_events(id, event_type, subject_id, props) values (p_id, p_event_type, auth.uid(), p_props)
    on conflict (id) do nothing;
  return jsonb_build_object('recorded', found);
end;
$$;

-- ------------------------------------------- A04 authoritative metrics
-- Distinct-person counts per window from source-of-truth tables (never events):
-- paid = first non-reversed manual receipt; activation != payment.
create function or_private.pi_metric_counts(p_start date, p_end date)
returns table(metric_id text, eligible_distinct bigint, numerator bigint, denominator bigint)
language sql stable security definer set search_path = '' as $$
  with cohort as (
    select r.id, r.trainee_id from public.coach_trainees r
    where timezone('Asia/Jerusalem', r.created_at)::date >= p_start and timezone('Asia/Jerusalem', r.created_at)::date < p_end
  ), paid as (
    select c.trainee_id from cohort c where exists (select 1 from public.payment_records p where p.relationship_id = c.id
      and p.reversed_at is null and p.received_on >= p_start and p.received_on < p_end)
  ), ending as (
    -- cohort by the ORIGINAL term end, so a renewal (which extends ends_on) stays in its window
    select m.relationship_id, m.id, (m.starts_on + make_interval(months => m.initial_months))::date as term_end
    from public.memberships m
    where (m.starts_on + make_interval(months => m.initial_months))::date >= p_start
      and (m.starts_on + make_interval(months => m.initial_months))::date < p_end and m.status <> 'changed'
  ), renewed as (
    select e.relationship_id from ending e where exists (select 1 from public.membership_events v where v.membership_id = e.id and v.kind = 'renewed')
      or exists (select 1 from public.memberships n where n.relationship_id = e.relationship_id and n.id <> e.id and n.starts_on >= e.term_end)
  ), payers as (
    select distinct p.relationship_id from public.payment_records p where p.reversed_at is null and p.received_on >= p_start and p.received_on < p_end
  ), refunded as (
    select distinct p.relationship_id from public.payment_records p join public.payment_refunds f on f.payment_id = p.id
    where p.reversed_at is null and f.reversed_at is null and p.received_on >= p_start and p.received_on < p_end
      and f.refunded_on >= p_start and f.refunded_on < p_end
  ), tasks as (
    -- only people whose opt-in is still current
    select e.subject_id, e.event_type from or_private.pi_events e
    where e.event_type in ('task_started','task_completed') and timezone('Asia/Jerusalem', e.recorded_at)::date >= p_start
      and timezone('Asia/Jerusalem', e.recorded_at)::date < p_end
      and or_private.current_consent(e.subject_id, 'local_measurement') = 'granted'
  ), started as (select distinct subject_id from tasks where event_type = 'task_started'
  ), succeeded as (select distinct t.subject_id from tasks t join started s on s.subject_id = t.subject_id where t.event_type = 'task_completed'
  )
  select 'paid_conversion', (select count(distinct trainee_id) from cohort), (select count(distinct trainee_id) from paid), (select count(distinct trainee_id) from cohort)
  union all
  select 'renewal_rate', (select count(distinct relationship_id) from ending), (select count(distinct relationship_id) from renewed), (select count(distinct relationship_id) from ending)
  union all
  select 'churn_rate', (select count(distinct relationship_id) from ending),
    (select count(distinct relationship_id) from ending) - (select count(distinct relationship_id) from renewed), (select count(distinct relationship_id) from ending)
  union all
  select 'refund_rate', (select count(*) from payers), (select count(*) from refunded), (select count(*) from payers)
  union all
  select 'task_success', (select count(*) from started), (select count(*) from succeeded), (select count(*) from started)
$$;

-- ------------------------------------------------- A06 aggregation/queue
create table or_private.pi_reports (
  id uuid primary key default gen_random_uuid(),
  window_start date not null,
  window_end date not null check (window_end > window_start),
  body jsonb not null,
  suppressed jsonb not null default '[]'::jsonb,
  state text not null check (state in ('queued','sent','failed','cancelled','suppressed')),
  attempts integer not null default 0,
  claimed_until timestamptz,
  receiver_code text check (receiver_code ~ '^[a-z_]{1,40}$'),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (window_start, window_end)
);
alter table or_private.pi_reports enable row level security;

-- Builds one fixed monthly window. Rows below k (or with a complement below k)
-- are suppressed; only approved registry metrics; no overlapping windows.
create function or_private.pi_compose(p_window_start date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s or_private.pi_settings;
  w_end date;
  rows jsonb := '[]'::jsonb;
  dropped jsonb := '[]'::jsonb;
  c record;
begin
  select * into s from or_private.pi_settings;
  if p_window_start is null or extract(day from p_window_start) <> 1 then
    raise exception using errcode = '22023', message = 'invalid_window';
  end if;
  w_end := (p_window_start + interval '1 month')::date;
  if w_end > or_private.today() then
    raise exception using errcode = '22023', message = 'window_not_closed';
  end if;
  for c in select * from or_private.pi_metric_counts(p_window_start, w_end) m where m.metric_id = any(s.approved_metrics) order by m.metric_id loop
    if c.eligible_distinct >= s.k_threshold and c.numerator >= s.k_threshold and c.denominator >= 2 * s.k_threshold
       and c.denominator - c.numerator >= s.k_threshold then
      rows := rows || jsonb_build_array(jsonb_build_object('metric_id', c.metric_id, 'eligible_distinct', c.eligible_distinct,
        'numerator', c.numerator, 'denominator', c.denominator));
    else
      dropped := dropped || jsonb_build_array(c.metric_id);
    end if;
  end loop;
  return jsonb_build_object('body', jsonb_build_object('schema_version', 1, 'installation_code', coalesce(s.installation_code, 'unconfigured'),
    'window_start', p_window_start, 'window_end', w_end, 'release_group', s.release_group, 'rows', rows), 'suppressed', dropped);
end;
$$;

-- Stores a window only while export is enabled and approved, so a build with
-- export off can never lock a window as permanently suppressed.
create function or_private.pi_build_report(p_window_start date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s or_private.pi_settings;
  composed jsonb;
  w_end date;
  r or_private.pi_reports;
begin
  select * into s from or_private.pi_settings;
  if not s.research_export_enabled or s.export_approved_at is null then
    raise exception using errcode = '55000', message = 'export_disabled';
  end if;
  composed := or_private.pi_compose(p_window_start);
  w_end := (p_window_start + interval '1 month')::date;
  select * into r from or_private.pi_reports where window_start = p_window_start and window_end = w_end;
  if found then return jsonb_build_object('id', r.id, 'state', r.state, 'body', r.body, 'suppressed', r.suppressed); end if;
  if exists (select 1 from or_private.pi_reports x where x.window_start < w_end and p_window_start < x.window_end) then
    raise exception using errcode = '23505', message = 'overlapping_window';
  end if;
  insert into or_private.pi_reports(window_start, window_end, body, suppressed, state)
    values (p_window_start, w_end, composed->'body', composed->'suppressed',
      case when jsonb_array_length(composed->'body'->'rows') = 0 then 'suppressed' else 'queued' end)
    returning * into r;
  return jsonb_build_object('id', r.id, 'state', r.state, 'body', r.body, 'suppressed', r.suppressed);
end;
$$;

-- Scheduled: build the last closed month once, only when export is enabled and approved.
create function or_private.pi_build_due()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  last_month date := (date_trunc('month', or_private.today()::timestamp) - interval '1 month')::date;
begin
  if not (select research_export_enabled and export_approved_at is not null from or_private.pi_settings) then
    return jsonb_build_object('built', false, 'reason', 'export_disabled');
  end if;
  if exists (select 1 from or_private.pi_reports where window_start = last_month) then
    return jsonb_build_object('built', false, 'reason', 'already_built');
  end if;
  return jsonb_build_object('built', true, 'report', or_private.pi_build_report(last_month));
end;
$$;

-- Owner preview of exactly what would leave OR for a window (built, not sent).
create function or_private.pi_preview(p_window_start date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  stored jsonb;
begin
  perform or_private.require_owner(false);
  select jsonb_build_object('body', r.body, 'suppressed', r.suppressed, 'state', r.state) into stored
    from or_private.pi_reports r where r.window_start = p_window_start;
  return coalesce(stored, or_private.pi_compose(p_window_start) || '{"state":"not_built"}'::jsonb);
end;
$$;

-- Service-only adapter hooks (A07). Export runs only while enabled and approved.
-- Lease-based claim so concurrent job runs never send the same report twice.
create function or_private.pi_next_report()
returns jsonb language sql volatile security definer set search_path = '' as $$
  update or_private.pi_reports r set claimed_until = now() + interval '2 minutes'
  where r.id = (select x.id from or_private.pi_reports x cross join or_private.pi_settings s
    where x.state = 'queued' and s.research_export_enabled and s.export_approved_at is not null
      and (x.claimed_until is null or x.claimed_until < now())
    order by x.window_start limit 1 for update of x skip locked)
  returning jsonb_build_object('id', r.id, 'body', r.body, 'installation_code', (select installation_code from or_private.pi_settings))
$$;

create function or_private.pi_record_delivery(p_id uuid, p_status integer, p_code text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update or_private.pi_reports set attempts = attempts + 1,
    receiver_code = case when p_code ~ '^[a-z_]{1,40}$' then p_code else 'unknown' end,
    state = case when p_status in (200, 201) then 'sent' when p_status in (409, 422, 403) or attempts + 1 >= 10 then 'failed' else state end,
    claimed_until = null,
    sent_at = case when p_status in (200, 201) then now() else sent_at end
  where id = p_id and state = 'queued';
  insert into or_private.audit_events(action, subject_id, details)
    values ('pi_export_attempt', p_id, jsonb_build_object('status', p_status, 'code', p_code));
end;
$$;

-- -------------------------------------------------------------- wrappers
create function public.pi_controls_v1()
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.pi_controls() $$;
create function public.set_pi_controls_v1(p_local_measurement boolean default null, p_research_export boolean default null)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.set_pi_controls(p_local_measurement,p_research_export) $$;
create function public.record_ux_event_v1(p_id uuid, p_event_type text, p_props jsonb default '{}')
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.record_ux_event(p_id,p_event_type,p_props) $$;
create function public.pi_preview_v1(p_window_start date)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.pi_preview(p_window_start) $$;
create function public.pi_build_report_v1(p_window_start date)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.pi_build_report(p_window_start) $$;
create function public.pi_build_due_v1()
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.pi_build_due() $$;
create function public.pi_next_report_v1()
returns jsonb language sql volatile security invoker set search_path = '' as $$ select or_private.pi_next_report() $$;
create function public.pi_record_delivery_v1(p_id uuid, p_status integer, p_code text)
returns void language sql security invoker set search_path = '' as $$ select or_private.pi_record_delivery(p_id,p_status,p_code) $$;

revoke all on or_private.pi_event_types, or_private.pi_settings, or_private.pi_events, or_private.pi_reports
  from public, anon, authenticated;
revoke all on function or_private.pi_compose(date), or_private.pi_build_due(), public.pi_build_due_v1() from public, anon, authenticated, service_role;
grant execute on function or_private.pi_build_due(), public.pi_build_due_v1() to service_role;
grant execute on function or_private.pi_compose(date) to authenticated;
revoke all on function or_private.pi_metric_counts(date,date), or_private.pi_build_report(date), or_private.pi_next_report(),
  or_private.pi_record_delivery(uuid,integer,text), public.pi_build_report_v1(date), public.pi_next_report_v1(),
  public.pi_record_delivery_v1(uuid,integer,text)
  from public, anon, authenticated, service_role;
grant execute on function or_private.pi_build_report(date), or_private.pi_next_report(), or_private.pi_record_delivery(uuid,integer,text),
  public.pi_build_report_v1(date), public.pi_next_report_v1(), public.pi_record_delivery_v1(uuid,integer,text) to service_role;
grant execute on function or_private.pi_controls(), or_private.set_pi_controls(boolean,boolean), or_private.record_ux_event(uuid,text,jsonb),
  or_private.pi_preview(date), public.pi_controls_v1(), public.set_pi_controls_v1(boolean,boolean),
  public.record_ux_event_v1(uuid,text,jsonb), public.pi_preview_v1(date)
to authenticated;

alter table or_private.job_runs drop constraint job_runs_job_check;
alter table or_private.job_runs add constraint job_runs_job_check
  check (job in ('membership','engagement','media_deletion','export_purge','retention','eos_export'));

-- Withdrawing local measurement erases that person's optional events.
create function or_private.erase_measurement_on_withdrawal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.purpose = 'local_measurement' and new.decision = 'withdrawn' then
    delete from or_private.pi_events where subject_id = new.profile_id;
  end if;
  return new;
end;
$$;
create trigger purpose_consents_erase_measurement after insert on public.purpose_consents
for each row execute function or_private.erase_measurement_on_withdrawal();
revoke all on function or_private.erase_measurement_on_withdrawal() from public, anon, authenticated, service_role;

-- Optional events are a retention dataset (period still requires O08 approval).
alter table or_private.retention_policies drop constraint retention_policies_dataset_check;
alter table or_private.retention_policies add constraint retention_policies_dataset_check
  check (dataset in ('notifications','export_jobs','rate_windows','pi_events'));
