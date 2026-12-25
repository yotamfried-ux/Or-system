-- The price list in plain fields. Every save is a new published version with a
-- start date; memberships keep the version, price and terms they were opened with.
alter table public.plan_versions
  add column title text check (char_length(btrim(title)) between 1 and 120),
  add column price_basis text check (price_basis in ('month','term'));

alter table public.plan_versions drop constraint plan_versions_state_check;
alter table public.plan_versions add constraint plan_versions_state_check
  check (state in ('draft','published','retired','withdrawn'));

-- A change that has not started yet can be withdrawn. Anything that was ever
-- in force stays exactly as published.
create or replace function or_private.lock_plan_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.state <> 'draft' then raise exception using errcode = '55000', message = 'published_plan_immutable'; end if;
    return old;
  end if;
  if old.state in ('retired','withdrawn') then
    raise exception using errcode = '55000', message = 'published_plan_immutable';
  end if;
  if old.state = 'published' and new.state = 'withdrawn' and old.effective_from > or_private.today()
    and (to_jsonb(new) - array['state','revision']) = (to_jsonb(old) - array['state','revision']) then
    return new;
  end if;
  if old.state = 'published' and not (
    new.state = 'retired'
    and (to_jsonb(new) - array['state','revision','effective_until'])
      = (to_jsonb(old) - array['state','revision','effective_until'])
    and (new.effective_until is not distinct from old.effective_until
      or (old.effective_until is null and new.effective_until is not null))
  ) then
    raise exception using errcode = '55000', message = 'published_plan_immutable';
  end if;
  return new;
end $$;

-- One answer to "what does this package cost on this date": the version that
-- started last. When it is not offered, the package is not offered; an older
-- price never comes back in its place.
create function or_private.plan_on(p_plan uuid, p_on date) returns public.plan_versions
language sql stable security definer set search_path = '' as $$
  select v from public.plan_versions v
  where v.plan_id = p_plan and v.state in ('published','retired') and v.effective_from <= p_on
    and (v.effective_until is null or v.effective_until > p_on)
  order by v.effective_from desc, v.version desc limit 1
$$;
revoke all on function or_private.plan_on(uuid,date) from public, anon, authenticated;

create function or_private.plan_offered(p_version uuid, p_on date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select w.id = v.id and w.available from public.plan_versions v
    cross join lateral or_private.plan_on(v.plan_id, p_on) w where v.id = p_version), false)
$$;
revoke all on function or_private.plan_offered(uuid,date) from public, anon, authenticated;

create or replace function or_private.plan_version_json(v public.plan_versions) returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb(v) - 'published_by' - case when coalesce(or_private.is_owner(), false) then '' else 'change_reason' end
    || jsonb_build_object('code', p.code, 'tier', p.tier, 'title', coalesce(v.title, p.title))
  from public.plans p where p.id = v.plan_id
$$;

create or replace function or_private.list_plans(p_on date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(or_private.is_owner(), false) then
    return coalesce((select jsonb_agg(or_private.plan_version_json(v) order by p.code, v.version)
      from public.plan_versions v join public.plans p on p.id = v.plan_id), '[]'::jsonb);
  end if;
  if coalesce(or_private.is_coach(), false) then
    return coalesce((select jsonb_agg(or_private.plan_version_json(v) order by p.code)
      from public.plans p cross join lateral or_private.plan_on(p.id, coalesce(p_on, or_private.today())) v
      where v.id is not null and v.available), '[]'::jsonb);
  end if;
  raise exception using errcode = '42501', message = 'coach_required';
end $$;

-- What can be chosen when a membership is opened or changed, today and from
-- each later date on which a price or an offer changes.
create function or_private.plan_offers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(or_private.is_coach(), false) then
    raise exception using errcode = '42501', message = 'coach_required';
  end if;
  return coalesce((
    with points as (
      select p.id, p.code, d.on_date from public.plans p cross join lateral (
        select or_private.today() on_date
        union select v.effective_from from public.plan_versions v where v.plan_id = p.id
          and v.state in ('published','retired') and v.effective_from > or_private.today()
        union select v.effective_until from public.plan_versions v where v.plan_id = p.id
          and v.state in ('published','retired') and v.effective_until > or_private.today()) d
    )
    select jsonb_agg(jsonb_build_object('plan_id', x.id, 'from', x.on_date,
      'offer', case when v.available then or_private.plan_version_json(v) - 'change_reason' end) order by x.code, x.on_date)
    from points x left join lateral or_private.plan_on(x.id, x.on_date) v on true), '[]'::jsonb);
end $$;
revoke all on function or_private.plan_offers() from public, anon;
grant execute on function or_private.plan_offers() to authenticated;

create function or_private.price_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform or_private.require_owner(false);
  return coalesce((select jsonb_agg(jsonb_build_object('plan_id', p.id, 'code', p.code, 'tier', p.tier,
      'now', case when cur.id is not null then or_private.plan_version_json(cur) end,
      'next', case when nxt.id is not null then or_private.plan_version_json(nxt) end,
      'last', case when lst.id is not null then or_private.plan_version_json(lst) end,
      'seen', (select max(s.version) from public.plan_versions s where s.plan_id = p.id),
      'members', (select count(*) from public.memberships m join public.plan_versions mv on mv.id = m.plan_version_id
        where mv.plan_id = p.id and m.status = 'active'))
      order by case p.tier when 'basic' then 1 when 'premium' then 2 when 'personal' then 3 else 4 end, p.created_at, p.code)
    from public.plans p
    left join lateral or_private.plan_on(p.id, or_private.today()) cur on true
    left join lateral (select v.* from public.plan_versions v where v.plan_id = p.id and v.state = 'published'
      and v.effective_from > or_private.today() order by v.effective_from desc, v.version desc limit 1) nxt on true
    left join lateral (select v.* from public.plan_versions v where v.plan_id = p.id and v.state <> 'withdrawn'
      order by (v.state <> 'draft') desc, v.effective_from desc, v.version desc limit 1) lst on true), '[]'::jsonb);
end $$;
revoke all on function or_private.price_list() from public, anon;
grant execute on function or_private.price_list() to authenticated;

-- p_plan is a new id for a new package. p_seen is the last version number the
-- form was filled from (null for a new package).
create function or_private.save_price(p_version uuid, p_plan uuid, p_seen integer, p_price jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  package public.plans;
  prior public.plan_versions;
  v public.plan_versions;
  latest integer;
  start_on date;
  lines jsonb := coalesce(p_price->'included', '[]'::jsonb);
  existing jsonb;
begin
  perform or_private.require_owner(false);
  if p_version is null or p_plan is null or jsonb_typeof(p_price) is distinct from 'object'
    or exists (select 1 from jsonb_object_keys(p_price) k where k <> all(array['tier','title','price_minor','price_basis',
      'contract_months','session_count','included','available','effective_from']))
    or jsonb_typeof(p_price->'available') is distinct from 'boolean'
    or char_length(btrim(coalesce(p_price->>'title',''))) not between 1 and 120
    or coalesce(p_price->>'price_basis','') not in ('month','term')
    or jsonb_typeof(lines) <> 'array' then
    raise exception using errcode = '22023', message = 'invalid_plan_input';
  end if;
  if jsonb_array_length(lines) > 20 or exists (select 1 from jsonb_array_elements(lines) x
    where jsonb_typeof(x) <> 'string' or char_length(btrim(x#>>'{}')) not between 1 and 200) then
    raise exception using errcode = '22023', message = 'invalid_plan_input';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('price:' || p_plan::text, 0));
  select * into v from public.plan_versions where id = p_version;
  if found then
    existing := jsonb_build_object('title', v.title, 'price_minor', v.price_minor, 'price_basis', v.price_basis,
      'contract_months', v.contract_months, 'session_count', v.session_count, 'included', coalesce(v.entitlements->'included','[]'),
      'available', v.available, 'effective_from', v.effective_from);
    if v.plan_id <> p_plan or v.state = 'draft' or existing is distinct from
      jsonb_build_object('session_count', null, 'included', lines) || (p_price - 'tier') || jsonb_build_object('title', btrim(p_price->>'title'),'included',lines) then
      raise exception using errcode = '23505', message = 'plan_request_conflict';
    end if;
    return or_private.plan_version_json(v);
  end if;
  begin
    start_on := (p_price->>'effective_from')::date;
  exception when others then raise exception using errcode = '22023', message = 'invalid_plan_input'; end;
  if start_on is null or not isfinite(start_on) then raise exception using errcode = '22023', message = 'invalid_plan_input'; end if;
  if start_on < or_private.today() then
    raise exception using errcode = '22023', message = 'no_retroactive_publication';
  end if;

  select * into package from public.plans where id = p_plan for update;
  if not found then
    if p_seen is not null then raise exception using errcode = '42501', message = 'plan_unavailable'; end if;
    if coalesce(p_price->>'tier','') not in ('basic','premium','personal','group') then
      raise exception using errcode = '22023', message = 'invalid_plan_input';
    end if;
    insert into public.plans(id, code, tier, title)
      values (p_plan, 'plan-' || replace(p_plan::text, '-', ''), p_price->>'tier', btrim(p_price->>'title')) returning * into package;
    perform or_private.audit('plan_created', null, p_plan);
  else
    select max(version) into latest from public.plan_versions where plan_id = p_plan;
    if p_seen is distinct from latest then raise exception using errcode = '40001', message = 'stale_revision'; end if;
    if p_price ? 'tier' and p_price->>'tier' <> package.tier then
      raise exception using errcode = '22023', message = 'invalid_plan_input';
    end if;
  end if;
  if coalesce(jsonb_typeof(p_price->'session_count'),'null') <> 'null' and package.tier not in ('personal','group') then
    raise exception using errcode = '22023', message = 'sessions_not_applicable';
  end if;

  -- Fields that this form does not show are carried from the last version.
  select * into prior from public.plan_versions where plan_id = p_plan and state <> 'withdrawn'
    order by (state <> 'draft') desc, effective_from desc, version desc limit 1;
  update public.plan_versions set state = 'withdrawn', revision = revision + 1
    where plan_id = p_plan and state = 'published' and effective_from > or_private.today();
  begin
    insert into public.plan_versions(id, plan_id, version, state, title, price_minor, price_basis, currency, contract_months,
      session_count, renewal, freeze_allowed, response_cadence, entitlements, available, effective_from,
      change_reason, published_at, published_by)
    values (p_version, p_plan, coalesce(latest, 0) + 1, 'published', btrim(p_price->>'title'), (p_price->>'price_minor')::bigint,
      p_price->>'price_basis', coalesce(prior.currency, 'ILS'), (p_price->>'contract_months')::integer,
      (p_price->>'session_count')::integer,
      coalesce(prior.renewal, case when package.tier in ('basic','premium') then 'monthly' else 'none' end),
      coalesce(prior.freeze_allowed, false), prior.response_cadence,
      (coalesce(prior.entitlements, '{}') - 'included') || case when jsonb_array_length(lines) > 0 then jsonb_build_object('included', lines) else '{}' end,
      (p_price->>'available')::boolean, start_on, 'price list', clock_timestamp(), auth.uid())
    returning * into v;
  exception when invalid_text_representation or numeric_value_out_of_range or not_null_violation or check_violation then
    raise exception using errcode = '22023', message = 'invalid_plan_input';
  end;
  perform or_private.audit('plan_version_published', null, p_version);
  return or_private.plan_version_json(v);
end $$;
revoke all on function or_private.save_price(uuid,uuid,integer,jsonb) from public, anon;
grant execute on function or_private.save_price(uuid,uuid,integer,jsonb) to authenticated;

create function or_private.withdraw_price(p_version uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.plan_versions;
begin
  perform or_private.require_owner(false);
  select * into v from public.plan_versions where id = p_version for update;
  if not found or v.state = 'draft' then raise exception using errcode = '42501', message = 'plan_unavailable'; end if;
  if v.state = 'withdrawn' then return or_private.plan_version_json(v); end if;
  if v.effective_from <= or_private.today() then
    raise exception using errcode = '55000', message = 'price_already_started';
  end if;
  update public.plan_versions set state = 'withdrawn', revision = revision + 1 where id = p_version returning * into v;
  perform or_private.audit('plan_version_withdrawn', null, p_version);
  return or_private.plan_version_json(v);
end $$;
revoke all on function or_private.withdraw_price(uuid) from public, anon;
grant execute on function or_private.withdraw_price(uuid) to authenticated;

create or replace function or_private.landing_plan_projection(c jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.ord), '[]'::jsonb) from (
    select req.ord, jsonb_strip_nulls(jsonb_build_object(
      'code', p.code, 'tier', p.tier, 'title', coalesce(v.title, p.title),
      'contract_months', v.contract_months, 'session_count', v.session_count,
      'renewal', v.renewal, 'freeze_allowed', v.freeze_allowed, 'response_cadence', v.response_cadence,
      'included', v.entitlements->'included',
      'note', nullif(btrim(req.item->>'note'), ''),
      'price_minor', case when coalesce((req.item->>'show_price')::boolean, false) then v.price_minor end,
      'price_basis', case when coalesce((req.item->>'show_price')::boolean, false) then v.price_basis end,
      'currency', case when coalesce((req.item->>'show_price')::boolean, false) then v.currency end)) j
    from jsonb_array_elements(coalesce(c->'plans','[]'::jsonb)) with ordinality req(item, ord)
    join public.plans p on p.code = req.item->>'code'
    cross join lateral or_private.plan_on(p.id, or_private.today()) v
    where v.id is not null and v.available
  ) x
$$;

-- These bodies stay as they are except for one expression each.
do $$
declare
  change record;
  body text;
begin
  for change in select * from (values
    -- The public page follows the price list on the day a price starts.
    ('or_private.landing_page()', 'then v.plans else', 'then or_private.landing_plan_projection(v.content) else'),
    ('or_private.start_membership_from_plan(uuid,uuid,uuid,date)',
      'or p_starts_on < v.effective_from or (v.effective_until is not null and p_starts_on >= v.effective_until)',
      'or not or_private.plan_offered(v.id, p_starts_on)'),
    ('or_private.change_membership_to_plan(uuid,uuid,integer,uuid,uuid)',
      'or not v.available or or_private.today() < v.effective_from',
      'or not or_private.plan_offered(v.id, or_private.today()) or or_private.today() < v.effective_from'),
    ('or_private.roster_candidates(jsonb,uuid,uuid[],date)', 'pl.title as plan_title', 'coalesce(pv.title, pl.title) as plan_title')
  ) x(signature, was, becomes) loop
    body := pg_get_functiondef(change.signature::regprocedure);
    if (length(body) - length(replace(body, change.was, ''))) <> length(change.was) then
      raise exception 'expected one place to change in %', change.signature;
    end if;
    execute replace(body, change.was, change.becomes);
  end loop;
end $$;
