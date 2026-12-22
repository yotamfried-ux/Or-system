-- No policy rows populated or activated. Approval of a version alone cannot
-- choose a legal interpretation for the certificate or block new workouts.
alter table or_private.medical_policies
  add column validity_basis text check(validity_basis in ('issue_age','renewal')),
  add column enforce_workout_start boolean not null default false,
  add constraint medical_start_requires_basis check(not enforce_workout_start or validity_basis is not null);

-- Preserve prior decisions exactly. New receipts record which rules were
-- presented; a review under a different version requires resubmission.
alter table public.medical_clearances
  add column submitted_policy_version integer references or_private.medical_policies(version),
  add column separate_renewal boolean not null default false;

create function or_private.capture_certificate_policy()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  policy or_private.medical_policies;
begin
  policy:=or_private.active_medical_policy();
  if policy.validity_basis is not null then
    if new.issued_on>or_private.today() or not isfinite(new.issued_on)
      or (new.issued_on+make_interval(months=>policy.certificate_max_age_months))::date<=or_private.today() then
      raise exception using errcode='22023',message='invalid_clearance_date';
    end if;
    new.submitted_policy_version:=policy.version;
    new.separate_renewal:=policy.validity_basis='renewal';
  elsif auth.uid() is not null then
    raise exception using errcode='PT409',message='clearance_policy_pending';
  end if;
  return new;
end;
$$;
create trigger clearance_policy_stamp before insert on public.medical_clearances
for each row execute function or_private.capture_certificate_policy();
revoke all on function or_private.capture_certificate_policy() from public,anon,authenticated;

alter table public.medical_clearances
  drop constraint medical_clearances_check,
  add constraint medical_clearances_review_dates check (
    (review_state='pending' and reviewed_at is null and valid_until is null)
    or (review_state='rejected' and reviewed_at is not null and valid_until is null)
    or (review_state='approved' and reviewed_at is not null and valid_until is not null
       and valid_until>issued_on and isfinite(valid_until)
       and case when submitted_policy_version is not null then
         medical_policy_version is not null
         and submitted_policy_version=medical_policy_version and renewal_due_on is not null
         and valid_until<=renewal_due_on
       else not separate_renewal and valid_until<=(issued_on+interval '3 months')::date end)
  ) not valid;

-- An issue date is tested for recency on receipt and on acceptance. Renewal
-- and an earlier physician limit are independent upper bounds. A reviewer
-- still has to choose a date. No certificate is approved by this migration.
create function or_private.certificate_dates(issued date, age_months integer, renewal_months integer,
  separate boolean, doctor_limit date)
returns table(receipt_before date,valid_through_limit date)
language sql immutable set search_path='' as $$
  select (issued+make_interval(months=>age_months))::date,
    least((issued+make_interval(months=>renewal_months))::date,doctor_limit,
      case when not separate then (issued+make_interval(months=>age_months))::date end)
$$;
revoke all on function or_private.certificate_dates(date,integer,integer,boolean,date) from public,anon,authenticated;

create or replace function or_private.review_medical_clearance(p_clearance_id uuid,p_approved boolean,p_valid_until date)
returns public.medical_clearances language plpgsql security definer set search_path='' as $$
declare
  clearance public.medical_clearances;
  result_state text:=case when p_approved then 'approved' else 'rejected' end;
  policy or_private.medical_policies;
  dates record;
begin
  select * into clearance from public.medical_clearances where id=p_clearance_id for update;
  if not found then raise exception using errcode='22023',message='medical_clearance_unavailable'; end if;
  if p_approved is null or p_approved<>(p_valid_until is not null) then
    raise exception using errcode='22023',message='invalid_medical_decision';
  end if;
  if clearance.review_state<>'pending' then
    if clearance.review_state=result_state and clearance.valid_until is not distinct from p_valid_until then return clearance; end if;
    raise exception using errcode='55000',message='clearance_review_final';
  end if;
  if p_approved then
    policy:=or_private.active_medical_policy();
    if policy.validity_basis is null or policy.version is distinct from clearance.submitted_policy_version
      or clearance.separate_renewal is distinct from (policy.validity_basis='renewal') then
      raise exception using errcode='PT409',message='clearance_policy_changed';
    end if;
    -- The service reviewer has no trainee identity. Verify both ownership
    -- and readiness under a row lock without granting the reviewer read ACLs.
    perform 1 from public.private_media m join public.coach_trainees r on r.id=m.relationship_id
      where m.id=clearance.media_id and m.relationship_id=clearance.relationship_id
        and r.active and r.trainee_id=m.owner_id and m.kind='medical_document'
        and m.state='ready' and not m.share_with_coach for share of m;
    if not found
      or not exists(select from public.health_declarations d where d.id=clearance.declaration_id
        and d.relationship_id=clearance.relationship_id and d.clearance_required and d.expires_on>or_private.today()
        and not exists(select from public.health_declarations newer where newer.relationship_id=d.relationship_id
          and (newer.signed_at,newer.id)>(d.signed_at,d.id))) then
      raise exception using errcode='22023',message='medical_clearance_unavailable';
    end if;
    select * into dates from or_private.certificate_dates(clearance.issued_on,policy.certificate_max_age_months,
      policy.renewal_interval_months,clearance.separate_renewal,clearance.physician_limit_on);
    if clearance.issued_on>or_private.today() or or_private.today()>=dates.receipt_before
      or (clearance.submitted_at at time zone 'Asia/Jerusalem')::date>=dates.receipt_before
      or p_valid_until<=or_private.today() or p_valid_until>dates.valid_through_limit then
      raise exception using errcode='22023',message='invalid_clearance_validity';
    end if;
  end if;
  update public.medical_clearances set review_state=result_state,reviewed_at=now(),valid_until=p_valid_until
    where id=clearance.id returning * into clearance;
  perform or_private.audit('medical_clearance_reviewed',clearance.relationship_id,clearance.id);
  return clearance;
end;
$$;

-- Restrict only the creation of a session, never a replay, a historical read
-- or the completion of an existing session. Serialize with new declarations.
create function or_private.check_workout_health()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if (or_private.active_medical_policy()).enforce_workout_start is true then
    perform 1 from public.coach_trainees where id=new.relationship_id and active for share;
    if not found or or_private.health_status(new.relationship_id)->>'state' is distinct from 'current' then
      raise exception using errcode='PT409',message='health_review_required';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function or_private.check_workout_health() from public,anon,authenticated;
create trigger workout_health_before_start before insert on public.workout_sessions
for each row execute function or_private.check_workout_health();

create or replace function or_private.clearance_upload_context(rel uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  status jsonb;
  policy or_private.medical_policies;
  notice jsonb;
begin
  status:=or_private.health_status(rel);
  policy:=or_private.active_medical_policy();
  notice:=or_private.published_content('collection_notice','health');
  if policy.validity_basis is null or notice is null
    or status->>'state' not in ('clearance_required','clearance_expired')
    or not exists(select from public.health_declarations d
       where d.id=(status->>'declaration_id')::uuid and d.relationship_id=rel
       and d.content_version_id=or_private.active_content('health',null))
  then return null; end if;
  return jsonb_build_object('declaration',status->>'declaration_id','policy',policy.version,
    'notice',notice->>'id','today',or_private.today(),
    'months',policy.certificate_max_age_months);
end;
$$;
