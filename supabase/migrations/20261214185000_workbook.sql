-- B13–15: business jobs use the same bounded definition for preview and file.
-- Subject-access jobs retain their separate identity and consent checks.
alter table or_private.export_jobs add column preview_digest text;
create function or_private.validate_workbook(p_kind text,p_filters jsonb,p_columns text[])
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if p_kind is null or p_filters->>'quick' not in ('all','attention','ending','inactive')
      or p_filters->>'sort' not in ('name','last_activity','remaining_sessions','expiry')
      or (p_filters ? 'part' and (p_filters->>'part') !~ '^[1-9][0-9]{0,5}$') then
    raise sqlstate '22023' using message='invalid_export_scope';
  end if;
  if p_kind not in ('customers','financial') or p_filters is null or jsonb_typeof(p_filters) <> 'object'
    or p_columns is null or cardinality(p_columns) = 0 or not (p_columns <@ or_private.export_columns(p_kind))
    or (select count(distinct c) from unnest(p_columns) c) <> cardinality(p_columns) then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end if;
  if p_kind = 'customers' and exists (select 1 from jsonb_object_keys(p_filters) k
      where k <> all(array['query','status','tier','plan_code','expiring_within_days','quick','sort','part'])) then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end if;
  if p_kind = 'financial' and (exists (select 1 from jsonb_object_keys(p_filters) k where k <> all(array['from','to','tier','part']))
      or not (p_filters ? 'from' and p_filters ? 'to')) then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end if;
end $$;
revoke all on function or_private.validate_workbook(text,jsonb,text[]) from public,anon,authenticated,service_role;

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
  perform or_private.validate_workbook(p_kind,p_filters,p_columns);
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


create function or_private.workbook_data(p_kind text,p_filters jsonb,p_columns text[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  part int:=coalesce((p_filters->>'part')::int,1);
  ordering text:=coalesce(p_filters->>'sort','name');
  dataset jsonb;
  total bigint;
  parts int;
  report jsonb;
  n int;
  result jsonb:=jsonb_build_object('kind',p_kind,'filters',p_filters,'columns',p_columns);
begin
  perform or_private.validate_workbook(p_kind,p_filters,p_columns);
  if p_kind='customers' then
    with src as materialized (select x from or_private.customer_rows_internal(p_filters) x),
    page as (select x from src order by
      case when ordering='name' then x->>'name' end collate "C" nulls last,
      case when ordering='last_activity' then (x->>'last_activity_at')::timestamptz end desc nulls last,
      case when ordering='remaining_sessions' then (x->>'remaining_sessions')::int end nulls last,
      case when ordering='expiry' then x->>'ends_on' end nulls last,
      x->>'relationship_id' limit 500 offset (part-1)*500)
    select (select count(*) from src),coalesce(jsonb_agg(x-array['email','phone','relationship_id','membership_id']),'[]')
      into total,dataset from page;
    result:=result||jsonb_build_object('rows',dataset,'total',total,'rowCount',jsonb_array_length(dataset));
    parts:=greatest(1,(total+499)/500);
  else
    report:=or_private.financial_slice((p_filters->>'from')::date,(p_filters->>'to')::date,p_filters->>'tier',500,
      jsonb_build_object('payments',part,'refunds',part,'outstanding',part,'by_plan',part));
    select greatest(1,(max(value::int)+499)/500),coalesce(sum(value::int),0),coalesce(sum(jsonb_array_length(report->key)),0)
      into parts,total,n from jsonb_each_text(report->'counts') where key=any(p_columns);
    if 'summary'=any(p_columns) then
      n:=n+4+7*(select count(*) from jsonb_object_keys(report->'by_currency'));
    end if;
    result:=result||jsonb_build_object('report',report,'total',total,'rowCount',n);
  end if;
  if part>parts then raise sqlstate '22023' using message='invalid_part'; end if;
  if parts>1 and not p_filters ? 'part' then raise sqlstate '22023' using message='export_requires_partition'; end if;
  return result||jsonb_build_object('parts',parts);
end $$;
revoke all on function or_private.workbook_data(text,jsonb,text[]) from public,anon,authenticated,service_role;

create function or_private.workbook_hash(p_data jsonb,p_id uuid,p_owner uuid)
returns text language sql immutable set search_path='' as $$
  select encode(extensions.digest(jsonb_build_array(p_id,p_owner,p_data)::text,'sha256'),'hex')
$$;
revoke all on function or_private.workbook_hash(jsonb,uuid,uuid) from public,anon,authenticated,service_role;

create function or_private.prepare_workbook(p_id uuid,p_kind text,p_filters jsonb,p_columns text[],p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare data jsonb; j or_private.export_jobs; token text;
begin
  perform or_private.require_owner(false);
  if p_digest is null then
    perform or_private.consume_rate('export_preview',30);
    data:=or_private.workbook_data(p_kind,p_filters,p_columns);
    return (data-array['rows','report','filters','columns'])||jsonb_build_object('preview',or_private.workbook_hash(data,p_id,auth.uid()));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('workbook:'||p_id,0));
  select * into j from or_private.export_jobs where id=p_id for update;
  if found then
    if j.owner_id<>auth.uid() or j.kind='subject_access' then raise sqlstate '42501' using message='export_unavailable'; end if;
    if j.preview_digest is distinct from p_digest then raise sqlstate '23505' using message='export_request_conflict'; end if;
    if j.state in ('expired','downloaded','failed') then return jsonb_build_object('state',j.state); end if;
    if j.kind<>p_kind or j.columns<>p_columns or j.filters<>p_filters then raise sqlstate '23505' using message='export_request_conflict'; end if;
    if j.state='ready' then
      if j.expires_at<=clock_timestamp() then
        update or_private.export_jobs set state='expired',file=null,filters=filters-'query',finished_at=clock_timestamp() where id=p_id;
        perform or_private.audit('export_expired',null,p_id);
        return jsonb_build_object('state','expired');
      end if;
      perform or_private.consume_rate('export_reissue',10);
      token:=encode(extensions.gen_random_bytes(32),'hex');
      update or_private.export_jobs set token_digest=extensions.digest(token,'sha256') where id=p_id;
      perform or_private.audit('export_token_reissued',null,p_id);
      return jsonb_build_object('state','ready','downloadToken',token,'expiresAt',j.expires_at,'rowCount',j.row_count);
    end if;
  else
    perform or_private.request_export(p_id,p_kind,p_filters,p_columns);
    update or_private.export_jobs set preview_digest=p_digest where id=p_id;
  end if;
  return jsonb_build_object('state','generating');
end $$;
revoke all on function or_private.prepare_workbook(uuid,text,jsonb,text[],text) from public,anon,service_role;
grant execute on function or_private.prepare_workbook(uuid,text,jsonb,text[],text) to authenticated;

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
  rows:=or_private.workbook_data(j.kind,j.filters,j.columns);
  if j.preview_digest is not null and j.preview_digest<>or_private.workbook_hash(rows,j.id,j.owner_id) then
    raise sqlstate 'PT409' using message='stale_preview';
  end if;
  return rows||jsonb_build_object('snapshot_at',now());
end $$;

-- Retire the unused helper with an invalid four-argument financial call.
create or replace function or_private.generate_export_payload(p_job_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select or_private.export_payload(p_job_id)
$$;
revoke all on function or_private.generate_export_payload(uuid) from public,anon,authenticated,service_role;
