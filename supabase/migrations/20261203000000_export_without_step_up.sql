-- Owner decision 2026-12-03: the customer/financial Excel export works WITHOUT an authenticator-app code (no TOTP step-up).
-- Still enforced unchanged: owner-only (require_owner), scope/column validation, rate and concurrency limits, audit trail,
-- server-side generation, one-time download token and expiry. Other step-up actions (payments, refunds, privacy decisions,
-- subject-access exports, PI controls) keep requiring step-up.
-- Bodies are identical to the latest definitions (20261201000300 request_export, 20261201000800 claim_export) except
-- require_owner(true) -> require_owner(false).

create or replace function or_private.request_export(p_job_id uuid, p_kind text, p_filters jsonb, p_columns text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j or_private.export_jobs;
begin
  perform or_private.require_owner(false);
  perform pg_advisory_xact_lock(hashtextextended('export_owner:' || auth.uid()::text, 0));
  select * into j from or_private.export_jobs where id = p_job_id;
  if found and j.owner_id <> auth.uid() then
    raise exception using errcode = '42501', message = 'export_unavailable';
  end if;
  if found then
    if j.kind <> p_kind or j.filters <> p_filters or j.columns <> p_columns then
      raise exception using errcode = '23505', message = 'export_request_conflict';
    end if;
    return jsonb_build_object('id', j.id, 'state', j.state);
  end if;
  if p_kind not in ('customers','financial') or p_filters is null or jsonb_typeof(p_filters) <> 'object'
    or p_columns is null or cardinality(p_columns) = 0 or not (p_columns <@ or_private.export_columns(p_kind))
    or (select count(distinct c) from unnest(p_columns) c) <> cardinality(p_columns) then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end if;
  if p_kind = 'customers' and exists (select 1 from jsonb_object_keys(p_filters) k
      where k <> all(array['query','status','tier','plan_code','expiring_within_days'])) then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end if;
  if p_kind = 'financial' and (exists (select 1 from jsonb_object_keys(p_filters) k where k <> all(array['from','to','tier']))
      or not (p_filters ? 'from' and p_filters ? 'to')) then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end if;
  -- Validate filters through the same definitions used by the screen.
  begin
    if p_kind = 'customers' then
      perform 1 from or_private.customer_rows_internal(p_filters) limit 1;
    else
      perform or_private.validate_period((p_filters->>'from')::date, (p_filters->>'to')::date);
      if p_filters ? 'tier' and (p_filters->>'tier') not in ('basic','premium','personal','group') then
        raise exception using errcode = '22023', message = 'invalid_export_scope';
      end if;
    end if;
  exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end;
  perform or_private.consume_rate('export_request', 5);
  if (select count(*) from or_private.export_jobs where owner_id = auth.uid() and state = 'generating'
      and created_at > now() - interval '10 minutes') >= 2 then
    raise exception using errcode = 'PT429', message = 'export_in_progress';
  end if;
  insert into or_private.export_jobs(id, owner_id, kind, filters, columns)
    values (p_job_id, auth.uid(), p_kind, p_filters, p_columns) returning * into j;
  perform or_private.audit_details(auth.uid(), 'export_requested', p_job_id, jsonb_build_object(
    'kind', p_kind, 'filter_keys', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(p_filters) k),
    'columns', to_jsonb(p_columns)));
  return jsonb_build_object('id', j.id, 'state', j.state);
end;
$$;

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
    perform or_private.require_owner(false);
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
