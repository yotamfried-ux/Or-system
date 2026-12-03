-- E04/L06: deliver an approved access/export request to the requester as a
-- private one-time XLSX, reusing the export job mechanism (B15). The owner
-- approves the request but never receives the subject's file; health answers
-- go only to the data subject.

alter table or_private.export_jobs drop constraint export_jobs_kind_check;
alter table or_private.export_jobs add constraint export_jobs_kind_check
  check (kind in ('customers','financial','subject_access'));
alter table or_private.export_jobs add column privacy_request_id uuid references public.privacy_requests(id);

create function or_private.request_subject_export(p_job_id uuid, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j or_private.export_jobs;
  r public.privacy_requests;
begin
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('export_owner:' || auth.uid()::text, 0));
  select * into j from or_private.export_jobs where id = p_job_id;
  if found then
    if j.owner_id <> auth.uid() or j.privacy_request_id is distinct from p_request_id then
      raise exception using errcode = '42501', message = 'export_unavailable';
    end if;
    return jsonb_build_object('id', j.id, 'state', j.state);
  end if;
  select * into r from public.privacy_requests where id = p_request_id and requester_id = auth.uid();
  if not found or r.kind not in ('access','export') or r.state <> 'approved' then
    raise exception using errcode = '42501', message = 'privacy_request_unavailable';
  end if;
  perform or_private.consume_rate('export_request', 5);
  insert into or_private.export_jobs(id, owner_id, kind, filters, columns, privacy_request_id)
    values (p_job_id, auth.uid(), 'subject_access', '{}'::jsonb, array['all'], p_request_id) returning * into j;
  perform or_private.audit_details(auth.uid(), 'export_requested', p_job_id, jsonb_build_object('kind', 'subject_access'));
  return jsonb_build_object('id', j.id, 'state', j.state);
end;
$$;

-- The subject's own data across all their relationships. Auth/session ids, other
-- people's private data and internal audit are excluded; chat contains both
-- sides of the subject's own conversations.
create function or_private.subject_access_payload(p_subject uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with rel as (select id from public.coach_trainees where trainee_id = p_subject)
  select jsonb_build_object(
    'profile', (select jsonb_agg(jsonb_build_object('display_name', p.display_name, 'created_at', p.created_at)) from public.profiles p where p.id = p_subject),
    'onboarding', (select jsonb_agg(to_jsonb(o) - 'relationship_id' - 'revision') from public.onboarding o where o.relationship_id in (select id from rel)),
    'memberships', (select jsonb_agg(jsonb_build_object('tier', m.tier, 'status', m.status, 'starts_on', m.starts_on, 'ends_on', m.ends_on,
      'remaining_sessions', m.remaining_sessions, 'price_minor', m.price_minor, 'currency', m.currency)) from public.memberships m where m.relationship_id in (select id from rel)),
    'payments', (select jsonb_agg(jsonb_build_object('received_on', p.received_on, 'amount_minor', p.amount_minor, 'currency', p.currency,
      'method', p.method, 'reversed', p.reversed_at is not null)) from public.payment_records p where p.relationship_id in (select id from rel)),
    'consents', (select jsonb_agg(jsonb_build_object('purpose', c.purpose, 'decision', c.decision, 'recorded_at', c.recorded_at)) from public.purpose_consents c where c.profile_id = p_subject),
    'terms_signatures', (select jsonb_agg(jsonb_build_object('content_version_id', c.content_version_id, 'signed_name', c.signed_name, 'signed_at', c.signed_at)) from public.consents c where c.relationship_id in (select id from rel)),
    'health_declarations', (select jsonb_agg(jsonb_build_object('signed_at', h.signed_at, 'expires_on', h.expires_on, 'answers', h.answers,
      'clearance_required', h.clearance_required)) from public.health_declarations h where h.relationship_id in (select id from rel)),
    'progress_metrics', (select jsonb_agg(to_jsonb(x) - 'relationship_id') from public.progress_metrics x where x.relationship_id in (select id from rel)),
    'protein_entries', (select jsonb_agg(to_jsonb(x) - 'relationship_id') from public.protein_entries x where x.relationship_id in (select id from rel)),
    'checkins', (select jsonb_agg(to_jsonb(x) - 'relationship_id' - 'schedule_id' - 'technique_media_id') from public.checkins x where x.relationship_id in (select id from rel)),
    'pain_reports', (select jsonb_agg(jsonb_build_object('notes', x.notes, 'created_at', x.created_at)) from public.pain_reports x where x.relationship_id in (select id from rel)),
    'workouts', (select jsonb_agg(jsonb_build_object('scheduled_at', c.scheduled_at, 'state', c.state)) from public.calendar_workouts c where c.relationship_id in (select id from rel)),
    'chat_messages', (select jsonb_agg(jsonb_build_object('from_me', m.sender_id = p_subject, 'body', m.body, 'created_at', m.created_at) order by m.created_at) from public.chat_messages m where m.relationship_id in (select id from rel)),
    'media_files', (select jsonb_agg(jsonb_build_object('kind', m.kind, 'state', m.state, 'photo_month', m.photo_month, 'photo_angle', m.photo_angle, 'created_at', m.created_at)) from public.private_media m where m.owner_id = p_subject),
    'privacy_requests', (select jsonb_agg(jsonb_build_object('kind', r.kind, 'state', r.state, 'created_at', r.created_at)) from public.privacy_requests r where r.requester_id = p_subject)
  )
$$;

create or replace function or_private.export_payload(p_job_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  j or_private.export_jobs;
  rows jsonb;
begin
  select * into j from or_private.export_jobs where id = p_job_id;
  if not found or j.state <> 'generating' then raise exception using errcode = '42501', message = 'export_unavailable'; end if;
  if j.kind = 'subject_access' then
    if not exists (select 1 from public.privacy_requests r where r.id = j.privacy_request_id and r.requester_id = j.owner_id
        and r.state = 'approved' and r.kind in ('access','export')) then
      raise exception using errcode = '42501', message = 'export_unavailable';
    end if;
    return jsonb_build_object('kind', j.kind, 'columns', to_jsonb(j.columns), 'filters', '{}'::jsonb, 'snapshot_at', now(),
      'sections', or_private.subject_access_payload(j.owner_id));
  end if;
  if not exists (select 1 from or_private.owner_grants g where g.profile_id = j.owner_id and g.revoked_at is null) then
    raise exception using errcode = '42501', message = 'export_unavailable';
  end if;
  if j.kind = 'customers' then
    select coalesce(jsonb_agg(x - 'email' - 'phone' - 'relationship_id' - 'membership_id' order by x->>'name' collate "C", x->>'relationship_id'), '[]'::jsonb)
      into rows from or_private.customer_rows_internal(j.filters) x;
    if jsonb_array_length(rows) > 20000 then raise exception using errcode = '22023', message = 'export_too_large'; end if;
    return jsonb_build_object('kind', j.kind, 'columns', to_jsonb(j.columns), 'filters', j.filters,
      'snapshot_at', now(), 'rows', rows);
  end if;
  return jsonb_build_object('kind', j.kind, 'columns', to_jsonb(j.columns), 'filters', j.filters, 'snapshot_at', now(),
    'report', or_private.financial_report_internal((j.filters->>'from')::date, (j.filters->>'to')::date, j.filters->>'tier'));
end;
$$;

-- Claim: business exports need owner + step-up; a subject-access file needs the
-- requester's own live session (identity was verified when the owner approved).
create or replace function or_private.claim_export(p_job_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j or_private.export_jobs;
begin
  select * into j from or_private.export_jobs where id = p_job_id for update;
  if found and j.kind = 'subject_access' then
    if not coalesce(or_private.has_live_session(), false) then
      raise exception using errcode = '42501', message = 'login_required';
    end if;
  else
    perform or_private.require_owner(true);
  end if;
  if not found or j.owner_id <> auth.uid() or p_token is null or p_token !~ '^[0-9a-f]{64}$'
    or j.token_digest is distinct from extensions.digest(p_token, 'sha256') then
    raise exception using errcode = '42501', message = 'export_unavailable';
  end if;
  if j.state = 'ready' and j.expires_at <= clock_timestamp() then
    update or_private.export_jobs set state = 'expired', file = null, filters = filters - 'query', finished_at = clock_timestamp() where id = p_job_id;
    perform or_private.audit('export_expired', null, p_job_id);
    return jsonb_build_object('id', p_job_id, 'state', 'expired');
  end if;
  if j.state <> 'ready' then
    return jsonb_build_object('id', p_job_id, 'state', j.state);
  end if;
  update or_private.export_jobs set state = 'downloaded', file = null, filters = filters - 'query', finished_at = clock_timestamp()
    where id = p_job_id;
  perform or_private.audit_details(auth.uid(), 'export_downloaded', p_job_id, jsonb_build_object('row_count', j.row_count, 'outcome', 'delivered', 'kind', j.kind));
  return jsonb_build_object('id', p_job_id, 'state', 'downloaded', 'kind', j.kind, 'row_count', j.row_count,
    'created_at', j.created_at, 'sha256', encode(j.file_sha256, 'hex'), 'file_base64', encode(j.file, 'base64'));
end;
$$;

create or replace function or_private.export_status(p_job_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  j or_private.export_jobs;
begin
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  select * into j from or_private.export_jobs where id = p_job_id and owner_id = auth.uid();
  if not found or (j.kind <> 'subject_access' and not coalesce(or_private.is_owner(), false)) then
    raise exception using errcode = '42501', message = 'export_unavailable';
  end if;
  return jsonb_build_object('id', j.id, 'kind', j.kind, 'state', case when j.state = 'ready' and j.expires_at <= now() then 'expired' else j.state end,
    'row_count', j.row_count, 'failure_code', j.failure_code, 'created_at', j.created_at, 'expires_at', j.expires_at);
end;
$$;

create function public.request_subject_export_v1(p_job_id uuid, p_request_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.request_subject_export(p_job_id,p_request_id) $$;

revoke all on function or_private.subject_access_payload(uuid) from public, anon, authenticated, service_role;
grant execute on function or_private.request_subject_export(uuid,uuid), public.request_subject_export_v1(uuid,uuid) to authenticated;
