-- No agreements or policy rows are activated by this release. Only an
-- approved policy referring to explicitly marked, signed terms opts in.
create function or_private.signed_v2(m public.memberships)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.membership_policies p
    join public.content_versions c on c.id=p.terms_id
    join public.consents s on s.content_version_id=c.id and s.relationship_id=m.relationship_id
    where p.id=m.policy_id and p.approved_at<=now() and c.kind='terms' and c.tier=m.tier
      and c.approved_at<=now() and c.content->>'service_policy'='v2')
$$;
revoke all on function or_private.signed_v2(public.memberships) from public,anon,authenticated;

create function or_private.require_v2_signature()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.policy_id is null and exists (
    select from public.content_versions c where c.id=or_private.active_content('terms',new.tier)
      and c.content->>'service_policy'='v2'
  ) then
    raise exception using errcode='PT409',message='membership_policy_unavailable';
  end if;
  if exists(select from public.membership_policies p join public.content_versions c on c.id=p.terms_id
      where p.id=new.policy_id and c.content->>'service_policy'='v2')
    and not or_private.signed_v2(new) then
    raise exception using errcode='PT409',message='signed_terms_required';
  end if;
  return new;
end;
$$;
revoke all on function or_private.require_v2_signature() from public,anon,authenticated;
create trigger membership_v2_signature before insert on public.memberships
for each row execute function or_private.require_v2_signature();
create trigger membership_v2_replacement before update of policy_id on public.memberships
for each row when (new.policy_id is distinct from old.policy_id) execute function or_private.require_v2_signature();

create or replace function or_private.lock_reviewed_version()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' and old.approved_at is not null then
    raise exception using errcode = '55000', message = 'published_content_immutable';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if new.approved_at is null then
    return new;
  end if;

  if tg_table_name = 'content_versions' then
    if new.kind = 'health' then
      if jsonb_typeof(new.content->'questions') is distinct from 'array' then
        raise exception using errcode = '22023', message = 'invalid_health_content';
      end if;
      if jsonb_array_length(new.content->'questions') not between 1 and 100
        or exists (
          select 1 from jsonb_array_elements(new.content->'questions') as q
          where jsonb_typeof(q) is distinct from 'object'
            or jsonb_typeof(q->'id') is distinct from 'string'
            or coalesce(q->>'id','') !~ '^[a-zA-Z0-9_-]{1,64}$'
            or coalesce(char_length(btrim(q->>'text')),0) not between 1 and 2000
            or jsonb_typeof(q->'text') is distinct from 'string'
        )
        or (select count(distinct q->>'id') from jsonb_array_elements(new.content->'questions') q)
          <> jsonb_array_length(new.content->'questions')
      then
        raise exception using errcode = '22023', message = 'invalid_health_content';
      end if;
    elsif new.kind = 'terms' and (jsonb_typeof(new.content->'text') is distinct from 'string'
       or jsonb_typeof(new.content->'disclaimer') is distinct from 'string'
       or coalesce(char_length(btrim(new.content->>'text')),0) < 1
       or coalesce(char_length(btrim(new.content->>'disclaimer')),0) < 1) then
      raise exception using errcode = '22023', message = 'invalid_terms_content';
    end if;
  else
    if not exists (
      select 1 from public.content_versions c where c.id = new.terms_id
        and c.kind = 'terms' and c.approved_at is not null and c.approved_at <= now()
        and (c.content->>'service_policy' = 'v2' is true or (
          (c.tier <> 'basic' or new.freeze_max_days is null)
          and (c.tier <> 'personal' or new.freeze_max_days is null or new.freeze_max_days <= 7)))
        and (not new.automatic_renewal or c.tier in ('basic','premium'))
    ) then
      raise exception using errcode = '22023', message = 'invalid_membership_policy';
    end if;
  end if;
  return new;
end;
$$;

-- Keep the original package immutable. Each renewed three/six-month
-- package gets its own window, even if approved before the previous end.
-- A monthly continuation does not issue a new three/six-month package.
create table or_private.package_renewals (
  membership uuid references public.memberships(id) not null,
  starts_on date not null,
  months integer not null check (months in (3,6)),
  primary key(membership,starts_on)
);
alter table or_private.package_renewals enable row level security;
revoke all on or_private.package_renewals from public,anon,authenticated,service_role;

create or replace function or_private.change_membership(
  p_membership_id uuid,p_request_id uuid,p_expected_revision integer,p_action text,p_payload jsonb
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  enrollment public.memberships;
  membership_policy public.membership_policies;
  existing_event public.membership_events;
  prior_freeze public.membership_freezes;
  is_coach boolean;
  input_data jsonb;
  result jsonb;
  event_kind text;
  start_day date;
  end_day date;
  deadline date;
  notice_days integer;
  use_v2 boolean;
  period_start date;
  period_months integer;
  renewal_months integer;
  replacement_id uuid;
  replacement_tier text;
  replacement_sessions integer;
begin
  select * into enrollment from public.memberships m where m.id = p_membership_id;
  if not found or not coalesce(or_private.can_access(enrollment.relationship_id),false) then
    raise exception using errcode = '42501', message = 'membership_unavailable';
  end if;
  is_coach := coalesce(or_private.is_relationship_coach(enrollment.relationship_id),false);
  if p_action is null or p_action not in ('freeze','revoke_freeze','request_cancellation','withdraw_cancellation','renew','cancel','change_tier','adopt_policy')
    or p_request_id is null or p_expected_revision is null or p_expected_revision < 0
    or jsonb_typeof(p_payload) is distinct from 'object' or pg_column_size(p_payload)>4096 then
    raise exception using errcode = '22023', message = 'invalid_membership_input';
  end if;
  if not is_coach and p_action not in ('request_cancellation','withdraw_cancellation') then
    raise exception using errcode = '42501', message = 'membership_unavailable';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_payload) k
    where not (k = any(case p_action
      when 'freeze' then array['starts_on','ends_on','exception_approved']
      when 'revoke_freeze' then array['freeze_id']
      when 'renew' then array['term_months']
      when 'change_tier' then array['replacement_id','tier','term_months','sessions']
      when 'adopt_policy' then array['policy_id']
      else array[]::text[] end))
  ) then
    raise exception using errcode = '22023', message = 'invalid_membership_input';
  end if;
  input_data := jsonb_build_object('action',p_action,'payload',p_payload);

  perform 1 from public.coach_trainees where id = enrollment.relationship_id and active for update;
  if not found then raise exception using errcode = '42501', message = 'membership_unavailable'; end if;
  select * into enrollment from public.memberships m where m.id = p_membership_id for update;
  select * into existing_event from public.membership_events e
    where e.membership_id = enrollment.id and e.request_id = p_request_id and e.kind <> 'session_used';
  if found then
    if existing_event.request is distinct from input_data then
      raise exception using errcode = '23505', message = 'membership_request_conflict';
    end if;
    return existing_event.result;
  end if;
  if enrollment.revision <> p_expected_revision then
    raise exception using errcode = '40001', message = 'stale_membership_revision';
  end if;
  if enrollment.status <> 'active' and (p_action not in ('renew','cancel') or enrollment.status <> 'expired') then
    raise exception using errcode = '55000', message = 'membership_inactive';
  end if;

  select * into membership_policy from public.membership_policies p
  where p.id = enrollment.policy_id and p.approved_at is not null and p.approved_at <= now();
  use_v2:=or_private.signed_v2(enrollment);

  case p_action
  when 'freeze' then
    if (not use_v2 and enrollment.tier = 'basic') or membership_policy.freeze_max_days is null or membership_policy.freeze_notice_days is null
      or (not use_v2 and enrollment.tier = 'personal' and p_payload->'exception_approved' is distinct from 'true'::jsonb) then
      raise exception using errcode = '22023', message = 'freeze_not_available';
    end if;
    start_day := (p_payload->>'starts_on')::date;
    end_day := (p_payload->>'ends_on')::date;
  if use_v2 and membership_policy.freeze_max_days is not null then
    select r.starts_on,r.months into period_start,period_months from or_private.package_renewals r
      where r.membership=enrollment.id and r.starts_on<=start_day order by r.starts_on desc limit 1;
    membership_policy.freeze_max_days:=least(membership_policy.freeze_max_days,
      case coalesce(period_months,enrollment.initial_months) when 3 then 7 when 6 then 14 end);
  end if;
    if start_day is null or end_day is null or not isfinite(start_day) or not isfinite(end_day)
      or end_day <= start_day
      or start_day < greatest(enrollment.starts_on,or_private.today() + membership_policy.freeze_notice_days)
      or end_day > enrollment.ends_on or enrollment.cancellation_requested_on is not null
      or exists (
        select 1 from public.membership_freezes f where f.membership_id = enrollment.id and f.cancelled_at is null
          and f.starts_on < end_day and f.ends_on > start_day
      )
      or (use_v2 and exists(select from or_private.package_renewals r where r.membership=enrollment.id
        and r.starts_on>start_day and r.starts_on<end_day))
      or (end_day - start_day) + coalesce((
        select sum(f.ends_on-f.starts_on) from public.membership_freezes f
        where f.membership_id = enrollment.id and f.cancelled_at is null
          and (not use_v2 or (f.starts_on>=coalesce(period_start,enrollment.starts_on)
            and f.starts_on<coalesce((select min(r.starts_on) from or_private.package_renewals r
              where r.membership=enrollment.id and r.starts_on>start_day),enrollment.ends_on)))
      ),0) > membership_policy.freeze_max_days then
      raise exception using errcode = '22023', message = 'invalid_freeze_dates';
    end if;
    insert into public.membership_freezes(id,membership_id,starts_on,ends_on)
    values (p_request_id,enrollment.id,start_day,end_day);
    if membership_policy.freeze_extends_term then
      enrollment.ends_on := enrollment.ends_on + (end_day - start_day);
    end if;
    event_kind := 'freeze_scheduled';
  when 'revoke_freeze' then
    select * into prior_freeze from public.membership_freezes f
    where f.id = (p_payload->>'freeze_id')::uuid and f.membership_id = enrollment.id
      and f.cancelled_at is null and f.starts_on > or_private.today() for update;
    if not found then raise exception using errcode = '22023', message = 'freeze_not_revocable'; end if;
    if membership_policy.freeze_extends_term then
      end_day := enrollment.ends_on - (prior_freeze.ends_on - prior_freeze.starts_on);
      if exists (
        select 1 from public.membership_freezes f where f.membership_id = enrollment.id
          and f.id <> prior_freeze.id and f.cancelled_at is null and f.ends_on > end_day
      ) then
        raise exception using errcode = '22023', message = 'freeze_revocation_conflict';
      end if;
      enrollment.ends_on := end_day;
    end if;
    update public.membership_freezes set cancelled_at = now() where id = prior_freeze.id;
    event_kind := 'freeze_revoked';
  when 'request_cancellation' then
    if enrollment.cancellation_requested_on is not null or or_private.today() >= enrollment.ends_on then
      raise exception using errcode = '55000', message = 'cancellation_already_pending_or_lapsed';
    end if;
    notice_days := case when use_v2 or enrollment.tier='personal' then 14 when enrollment.tier='group' then null else 10 end;
    deadline := case when notice_days is not null then or_private.business_deadline(enrollment.ends_on,notice_days) end;
    enrollment.cancellation_requested_on := or_private.today();
    enrollment.cancellation_deadline := deadline;
    event_kind := 'cancellation_requested';
  when 'withdraw_cancellation' then
    if enrollment.cancellation_requested_on is null or or_private.today() >= enrollment.ends_on then
      raise exception using errcode = '55000', message = 'cancellation_not_pending';
    end if;
    enrollment.cancellation_requested_on := null;
    enrollment.cancellation_deadline := null;
    event_kind := 'cancellation_withdrawn';
  when 'renew' then
    renewal_months := coalesce((p_payload->>'term_months')::integer,
      case when enrollment.tier in ('basic','premium') then 1 else enrollment.initial_months end);
    if (enrollment.tier in ('basic','premium') and renewal_months <> 1)
      or (enrollment.tier in ('personal','group') and renewal_months not in (3,6))
      or enrollment.cancellation_requested_on is not null
      or exists (select 1 from public.memberships m where m.relationship_id = enrollment.relationship_id
        and m.status = 'active' and m.id <> enrollment.id) then
      raise exception using errcode = '22023', message = 'invalid_renewal';
    end if;
    if use_v2 and renewal_months in (3,6) then
      insert into or_private.package_renewals(membership,starts_on,months)
      values(enrollment.id,greatest(enrollment.ends_on,or_private.today()),renewal_months);
    end if;
    enrollment.status := 'active';
    enrollment.ends_on := (greatest(enrollment.ends_on,or_private.today()) + make_interval(months => renewal_months))::date;
    if enrollment.initial_sessions is not null then
      enrollment.remaining_sessions := enrollment.initial_sessions;
    end if;
    event_kind := 'renewed';
  when 'cancel' then
    if enrollment.cancellation_requested_on is null then
      raise exception using errcode = '55000', message = 'cancellation_not_pending';
    end if;
    if or_private.today() < enrollment.ends_on then
      raise exception using errcode = '22023', message = 'early_cancellation_unavailable';
    end if;
    enrollment.status := 'cancelled';
    event_kind := 'cancelled';
  when 'change_tier' then
    replacement_id := (p_payload->>'replacement_id')::uuid;
    replacement_tier := p_payload->>'tier';
    replacement_sessions := (p_payload->>'sessions')::integer;
    renewal_months := (p_payload->>'term_months')::integer;
    if replacement_id is null or replacement_tier is null or replacement_tier = enrollment.tier
      or renewal_months is null then
      raise exception using errcode = '22023', message = 'invalid_replacement_enrollment';
    end if;
    enrollment.status := 'changed';
    event_kind := 'changed';
  when 'adopt_policy' then
    select * into membership_policy from public.membership_policies p
    where p.id = (p_payload->>'policy_id')::uuid
      and p.approved_at is not null and p.approved_at <= now()
      and p.terms_id = or_private.active_content('terms',enrollment.tier)
      and exists (
        select 1 from public.consents c where c.relationship_id = enrollment.relationship_id
          and c.content_version_id = p.terms_id
      );
    if not found or membership_policy.id = enrollment.policy_id
      or exists (
        select 1 from public.membership_freezes f where f.membership_id = enrollment.id and f.cancelled_at is null
      ) then raise exception using errcode = '22023', message = 'membership_policy_unavailable'; end if;
    enrollment.policy_id := membership_policy.id;
    event_kind := 'policy_adopted';
  end case;

  update public.memberships set
    ends_on = enrollment.ends_on, status = enrollment.status, revision = enrollment.revision + 1,
    cancellation_requested_on = enrollment.cancellation_requested_on, cancellation_deadline = enrollment.cancellation_deadline,
    remaining_sessions = enrollment.remaining_sessions, policy_id = enrollment.policy_id
  where id = enrollment.id returning * into enrollment;

  result := or_private.membership_result(enrollment);
  if p_action = 'request_cancellation' then
    result := result || jsonb_build_object('notice_deadline',deadline,
      'notice_state', case when deadline is null then 'unconfigured'
        when or_private.today() > deadline then 'review_required' else 'on_time' end);
  elsif p_action = 'change_tier' then
    result := result || jsonb_build_object('replacement',or_private.start_membership(
      enrollment.relationship_id,replacement_id,replacement_tier,or_private.today(),renewal_months,replacement_sessions
    ));
    update public.onboarding set tier = replacement_tier, revision = revision + 1, updated_at = now()
    where relationship_id = enrollment.relationship_id;
  end if;

  insert into public.membership_events(membership_id,relationship_id,request_id,kind,data,request,result)
  values (enrollment.id,enrollment.relationship_id,p_request_id,event_kind,p_payload,input_data,result);
  perform or_private.audit('membership_' || event_kind,enrollment.relationship_id,enrollment.id);
  if event_kind = 'renewed' then
    perform or_private.notify(
      (select coach_id from public.coach_trainees where id = enrollment.relationship_id),
      enrollment.relationship_id,'membership_renewed','membership-renewal:' || enrollment.id || ':' || enrollment.ends_on
    );
  end if;
  return result;
end;
$$;

create or replace function or_private.get_membership_summary(p_relationship_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  enrollment public.memberships;
  membership_policy public.membership_policies;
  notice_days integer;
  use_v2 boolean;
  period_start date;
  period_months integer;
begin
  if not coalesce(or_private.can_access(p_relationship_id),false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  select * into enrollment from public.memberships m where m.relationship_id = p_relationship_id
  order by (m.status = 'active') desc,m.starts_on desc,m.id desc limit 1;
  if not found then return null; end if;
  select * into membership_policy from public.membership_policies p
  where p.id = enrollment.policy_id and p.approved_at is not null and p.approved_at <= now();
  use_v2:=or_private.signed_v2(enrollment);
  if use_v2 and membership_policy.freeze_max_days is not null then
    select r.starts_on,r.months into period_start,period_months from or_private.package_renewals r
      where r.membership=enrollment.id and r.starts_on<=or_private.today() order by r.starts_on desc limit 1;
    membership_policy.freeze_max_days:=least(membership_policy.freeze_max_days,
      case coalesce(period_months,enrollment.initial_months) when 3 then 7 when 6 then 14 end);
  end if;
  notice_days := case when use_v2 or enrollment.tier='personal' then 14 when enrollment.tier='group' then null else 10 end;
  return or_private.membership_result(enrollment) || jsonb_build_object(
    'current_tier',or_private.current_tier(p_relationship_id),
    'notice_business_days',notice_days,
    'notice_deadline',case when enrollment.cancellation_requested_on is not null then enrollment.cancellation_deadline
      when notice_days is not null then or_private.business_deadline(enrollment.ends_on,notice_days) end,
    'service_policy',case when use_v2 then 'v2' else 'legacy' end,
    'reschedule_notice_hours',case when enrollment.tier='personal' then case when use_v2 then 48 else 24 end end,
    'terms_id',coalesce(membership_policy.terms_id,or_private.active_content('terms',enrollment.tier)),
    'response_window',membership_policy.response_window,
    'operating_hours',membership_policy.operating_hours,
    'freeze_max_days',membership_policy.freeze_max_days,
    'freeze_notice_days',membership_policy.freeze_notice_days
  );
end;
$$;

create or replace function or_private.run_membership_jobs(p_limit integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  due record;
  enrollment public.memberships;
  event_kind text;
  date_today date := or_private.today();
  affected integer := 0;
  renewal_notices integer := 0;
  health_notices integer := 0;
  deadline date;
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception using errcode = '22023', message = 'invalid_job_batch_size';
  end if;

  for due in
    select m.*, or_private.signed_v2(m) as use_v2, r.coach_id, p.terms_id, coalesce(p.automatic_renewal,false) auto_renew
    from public.memberships m
    join public.coach_trainees r on r.id = m.relationship_id and r.active
    left join public.membership_policies p on p.id = m.policy_id and p.approved_at <= now()
    where m.status = 'active' and m.ends_on <= date_today
    order by m.ends_on,m.id
    for update of m skip locked limit p_limit
  loop
    deadline := case
      when due.use_v2 and due.cancellation_requested_on is not null then due.cancellation_deadline
      else coalesce(due.cancellation_deadline,or_private.business_deadline(due.ends_on,
        case when due.use_v2 or due.tier='personal' then 14 else 10 end)) end;
    if due.cancellation_requested_on is not null and deadline is not null and (due.use_v2 or due.tier <> 'group')
        and due.cancellation_requested_on <= deadline then
      event_kind := 'cancelled';
      update public.memberships set status = 'cancelled', revision = revision + 1
      where id = due.id returning * into enrollment;
    elsif due.cancellation_requested_on is null and due.auto_renew and due.tier in ('basic','premium')
        and deadline is not null and exists (
          select 1 from public.consents c where c.relationship_id = due.relationship_id and c.content_version_id = due.terms_id
        ) then
      event_kind := 'renewed';
      update public.memberships set
        ends_on = (due.ends_on + interval '1 month')::date, revision = revision + 1
      where id = due.id returning * into enrollment;
    else
      event_kind := 'expired';
      update public.memberships set status = 'expired', revision = revision + 1
      where id = due.id returning * into enrollment;
    end if;

    insert into public.membership_events(membership_id,relationship_id,kind,data)
    values (enrollment.id,enrollment.relationship_id,event_kind,
      jsonb_build_object('previous_ends_on',due.ends_on,'ends_on',enrollment.ends_on,'deadline',deadline));
    perform or_private.audit('membership_' || event_kind,enrollment.relationship_id,enrollment.id);
    perform or_private.notify(
      due.coach_id,enrollment.relationship_id,
      case
        when event_kind = 'renewed' then 'membership_renewed'
        when event_kind = 'expired' and due.cancellation_requested_on is not null then 'membership_review_required'
        else 'membership_ended'
      end,
      'membership-job:' || enrollment.id || ':' || due.ends_on,
      case when event_kind = 'expired' and due.cancellation_requested_on is not null then 'attention' else 'normal' end
    );
    affected := affected + 1;
  end loop;

  for due in
    select m.id,m.relationship_id,m.ends_on,r.coach_id,r.trainee_id
    from public.memberships m
    join public.coach_trainees r on r.id = m.relationship_id and r.active
    join public.membership_policies p on p.id = m.policy_id and p.approved_at <= now()
    where m.status = 'active' and m.ends_on > date_today and p.renewal_notice_days is not null
      and m.ends_on <= date_today + p.renewal_notice_days
      and not exists (
        select 1 from public.notifications n where n.recipient_id = r.trainee_id
          and n.relationship_id = m.relationship_id and n.kind = 'membership_renewal_due'
          and n.dedupe_key = 'membership-due:' || m.id || ':' || m.ends_on
      )
    order by m.ends_on,m.id
    for update of m skip locked limit p_limit
  loop
    perform or_private.notify(due.trainee_id,due.relationship_id,'membership_renewal_due','membership-due:' || due.id || ':' || due.ends_on);
    perform or_private.notify(due.coach_id,due.relationship_id,'membership_renewal_due','membership-due:' || due.id || ':' || due.ends_on);
    renewal_notices := renewal_notices + 1;
  end loop;

  for due in
    with latest_declarations as (
      select distinct on (d.relationship_id) d.id,d.relationship_id,d.expires_on,d.clearance_required
      from public.health_declarations d
      order by d.relationship_id,d.signed_at desc,d.id desc
    )
    select candidates.*
    from (
      select d.id,d.relationship_id,r.trainee_id,'health_declaration_expired' as kind,d.expires_on as cutoff
      from latest_declarations d
      join public.coach_trainees r on r.id = d.relationship_id and r.active
      where d.expires_on <= date_today
      union all
      select d.id,d.relationship_id,r.trainee_id,'health_clearance_expired',max(c.valid_until)
      from latest_declarations d
      join public.coach_trainees r on r.id = d.relationship_id and r.active
      join public.medical_clearances c on c.declaration_id = d.id and c.review_state = 'approved'
      where d.expires_on > date_today and d.clearance_required
      group by d.id,d.relationship_id,r.trainee_id
      having max(c.valid_until) <= date_today
    ) candidates
    where not exists (
      select 1 from public.notifications n where n.recipient_id = candidates.trainee_id
        and n.relationship_id = candidates.relationship_id and n.kind = candidates.kind
        and n.dedupe_key = 'health-expiry:' || candidates.id || ':' || candidates.cutoff
    )
    order by candidates.cutoff,candidates.id limit p_limit
  loop
    perform or_private.notify(due.trainee_id,due.relationship_id,due.kind,'health-expiry:' || due.id || ':' || due.cutoff,'attention');
    health_notices := health_notices + 1;
  end loop;

  return jsonb_build_object('memberships_changed',affected,'renewal_notices',renewal_notices,'health_notices',health_notices);
end;
$$;
