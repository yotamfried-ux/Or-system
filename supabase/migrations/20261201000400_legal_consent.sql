-- E02 content registry (privacy, collection-point and purpose notices,
-- accessibility, cookies), E03 purpose-specific consent with withdrawal and
-- server-derived evidence, E10 privacy-by-default purposes and marketing
-- suppression (L02, L05, L18, L19). Publication stays an operator action
-- (ADR 0001 item 6): no client or owner path can approve content. With no
-- approved notice, collection behaviour is unchanged.

-- --------------------------------------------------------------- E02
alter table public.content_versions drop constraint content_versions_kind_check;
alter table public.content_versions drop constraint content_versions_check;
alter table public.content_versions
  add column locale text not null default 'he-IL' check (locale in ('he-IL')),
  add column content_sha256 bytea,
  add constraint content_versions_kind_check check (kind in
    ('health','terms','privacy_notice','collection_notice','purpose_notice','accessibility','cookies')),
  -- `tier` keeps its meaning for terms; for notices it carries the scope key.
  add constraint content_versions_check check (
    (kind = 'health' and tier is null)
    or (kind = 'terms' and coalesce(tier in ('basic','premium','personal','group'), false))
    or (kind in ('privacy_notice','accessibility','cookies') and tier is null)
    or (kind = 'collection_notice' and coalesce(tier in ('onboarding','health','progress_media','checkin','chat','measurement','support'), false))
    or (kind = 'purpose_notice' and coalesce(tier ~ '^[a-z][a-z0-9_]{1,40}$', false))
  );

-- Same as 20261130000100 except terms validation applies only to kind 'terms'
-- (new notice kinds are validated by seal_content_version).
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
        and (c.tier <> 'basic' or new.freeze_max_days is null)
        and (c.tier <> 'personal' or new.freeze_max_days is null or new.freeze_max_days <= 7)
        and (not new.automatic_renewal or c.tier in ('basic','premium'))
    ) then
      raise exception using errcode = '22023', message = 'invalid_membership_policy';
    end if;
  end if;
  return new;
end;
$$;

-- Hash on approval (immutable publication evidence) and minimal validation of new kinds.
create function or_private.seal_content_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then return old; end if;
  if new.approved_at is not null and new.kind not in ('health','terms') then
    if jsonb_typeof(new.content->'text') is distinct from 'string' or coalesce(char_length(btrim(new.content->>'text')),0) < 1
      or (new.kind in ('collection_notice','purpose_notice') and (
        jsonb_typeof(new.content->'controller') is distinct from 'string'
        or jsonb_typeof(new.content->'purpose') is distinct from 'string')) then
      raise exception using errcode = '22023', message = 'invalid_notice_content';
    end if;
  end if;
  -- Always computed by the database on approval; a supplied value is overwritten.
  if new.approved_at is not null and (tg_op = 'INSERT' or old.approved_at is null) then
    new.content_sha256 := extensions.digest(convert_to(new.content::text, 'UTF8'), 'sha256');
  end if;
  return new;
end;
$$;
create trigger content_seal before insert or update on public.content_versions
for each row execute function or_private.seal_content_version();

-- Published documents readable by anyone (legal pages must work before login, L12).
create function or_private.published_content(p_kind text, p_scope text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'kind', c.kind, 'scope', c.tier, 'version', c.version, 'locale', c.locale,
    'content', c.content, 'approved_at', c.approved_at, 'sha256', encode(c.content_sha256, 'hex'))
  from public.content_versions c
  where c.kind = p_kind and c.kind in ('privacy_notice','collection_notice','purpose_notice','accessibility','cookies')
    and c.tier is not distinct from p_scope and c.approved_at is not null and c.approved_at <= now()
  order by c.version desc limit 1
$$;

-- ------------------------------------------------------- E10 purposes
create table or_private.processing_purposes (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,40}$'),
  category text not null check (category in ('essential','optional')),
  channel text check (channel in ('email','sms','whatsapp','push','in_app')),
  active boolean not null default false,
  description text not null check (char_length(description) between 1 and 300)
);
-- Optional purposes are inactive until the owner and counsel approve them (O12, O17).
insert into or_private.processing_purposes(code, category, channel, active, description) values
  ('service_operation','essential',null,true,'Providing the contracted coaching service'),
  ('service_notifications','essential','in_app',true,'Operational in-app notifications'),
  ('marketing_email','optional','email',false,'Marketing messages by email (L19)'),
  ('marketing_sms','optional','sms',false,'Marketing messages by SMS (L19)'),
  ('marketing_whatsapp','optional','whatsapp',false,'Marketing messages by WhatsApp (L19)'),
  ('product_research','optional',null,false,'Aggregated product research (A-series, O17)'),
  ('testimonial_media','optional',null,false,'Use of images or quotes in publicity (L20)');
alter table or_private.processing_purposes enable row level security;
revoke all on or_private.processing_purposes from public, anon, authenticated;

create table public.purpose_consents (
  id uuid primary key,
  profile_id uuid not null references public.profiles(id),
  purpose text not null references or_private.processing_purposes(code),
  decision text not null check (decision in ('granted','withdrawn')),
  notice_version_id uuid references public.content_versions(id),
  recorded_at timestamptz not null default clock_timestamp(),
  check (decision = 'withdrawn' or notice_version_id is not null)
);
create index purpose_consents_latest on public.purpose_consents(profile_id, purpose, recorded_at desc, id desc);

create table or_private.contact_suppressions (
  profile_id uuid not null references public.profiles(id),
  channel text not null check (channel in ('email','sms','whatsapp','push')),
  source text not null default 'withdrawal' check (source in ('withdrawal','hard_opt_out','bounce')),
  created_at timestamptz not null default clock_timestamp(),
  primary key (profile_id, channel)
);

create function or_private.lock_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = '55000', message = 'append_only';
end;
$$;
create trigger purpose_consents_append_only before update or delete on public.purpose_consents
for each row execute function or_private.lock_append_only();

create function or_private.current_consent(p_profile_id uuid, p_purpose text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select c.decision from public.purpose_consents c where c.profile_id = p_profile_id and c.purpose = p_purpose
    order by c.recorded_at desc, c.id desc limit 1), 'none')
$$;

-- Actor and time are server-derived; the notice must be the approved version in force.
create function or_private.set_purpose_consent(p_request_id uuid, p_purpose text, p_granted boolean, p_notice_version_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  purpose_row or_private.processing_purposes;
  existing public.purpose_consents;
  wanted text;
begin
  wanted := 'withdrawn';
  if p_granted then wanted := 'granted'; end if;
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  select * into existing from public.purpose_consents where id = p_request_id;
  if found then
    if existing.profile_id <> auth.uid() or existing.purpose <> p_purpose or existing.decision <> wanted then
      raise exception using errcode = '23505', message = 'consent_request_conflict';
    end if;
    return jsonb_build_object('purpose', p_purpose, 'decision', existing.decision, 'recorded_at', existing.recorded_at);
  end if;
  select * into purpose_row from or_private.processing_purposes where code = p_purpose;
  if not found or purpose_row.category <> 'optional' or p_request_id is null or p_granted is null then
    raise exception using errcode = '22023', message = 'invalid_consent_purpose';
  end if;
  if p_granted then
    if not purpose_row.active then
      raise exception using errcode = '22023', message = 'purpose_not_active';
    end if;
    if p_notice_version_id is null or p_notice_version_id is distinct from
        (or_private.published_content('purpose_notice', p_purpose)->>'id')::uuid then
      raise exception using errcode = '22023', message = 'stale_or_unknown_notice';
    end if;
  end if;
  perform or_private.consume_rate('purpose_consent', 30);
  insert into public.purpose_consents(id, profile_id, purpose, decision, notice_version_id)
    values (p_request_id, auth.uid(), p_purpose, wanted, case when p_granted then p_notice_version_id end)
    returning * into existing;
  if purpose_row.channel in ('email','sms','whatsapp','push') then
    if p_granted then
      -- A new opt-in lifts only the suppression created by a previous withdrawal.
      delete from or_private.contact_suppressions where profile_id = auth.uid() and channel = purpose_row.channel and source = 'withdrawal';
    else
      insert into or_private.contact_suppressions(profile_id, channel) values (auth.uid(), purpose_row.channel)
        on conflict do nothing;
    end if;
  end if;
  perform or_private.audit_details(auth.uid(), 'purpose_consent_' || existing.decision, p_request_id,
    jsonb_build_object('purpose', p_purpose));
  return jsonb_build_object('purpose', p_purpose, 'decision', existing.decision, 'recorded_at', existing.recorded_at);
end;
$$;

create function or_private.my_consents()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('purpose', p.code, 'category', p.category, 'active', p.active,
      'decision', case when p.category = 'essential' then 'contract' else or_private.current_consent(auth.uid(), p.code) end,
      'notice', or_private.published_content('purpose_notice', p.code)->>'id') order by p.code)
    from or_private.processing_purposes p), '[]'::jsonb);
end;
$$;

-- The single gate every future outbound (non-operational) send must pass. Default: no.
create function or_private.may_contact_for(p_profile_id uuid, p_purpose text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.active and p.category = 'optional' and or_private.current_consent(p_profile_id, p.code) = 'granted'
      and (p.channel is null or not exists (select 1 from or_private.contact_suppressions s
        where s.profile_id = p_profile_id and s.channel = p.channel))
    from or_private.processing_purposes p where p.code = p_purpose), false)
$$;

-- --------------------------------------------- L02 collection notices
create table public.notice_receipts (
  profile_id uuid not null references public.profiles(id),
  content_version_id uuid not null references public.content_versions(id),
  collection_point text not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (profile_id, content_version_id)
);

create function or_private.acknowledge_notice(p_collection_point text, p_content_version_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_id uuid := (or_private.published_content('collection_notice', p_collection_point)->>'id')::uuid;
begin
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  if current_id is null or p_content_version_id is distinct from current_id then
    raise exception using errcode = '22023', message = 'stale_or_unknown_notice';
  end if;
  insert into public.notice_receipts(profile_id, content_version_id, collection_point)
    values (auth.uid(), current_id, p_collection_point) on conflict do nothing;
  return jsonb_build_object('collection_point', p_collection_point, 'content_version_id', current_id);
end;
$$;

-- When an approved notice exists for a collection point, the trainee must have
-- acknowledged the version in force before data is collected there.
create function or_private.require_collection_notice()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  point text := tg_argv[0];
  current_id uuid;
  subject uuid;
begin
  current_id := (or_private.published_content('collection_notice', point)->>'id')::uuid;
  if current_id is null then return new; end if;
  select trainee_id into subject from public.coach_trainees where id = new.relationship_id;
  if subject is distinct from auth.uid() then return new; end if;
  if not exists (select 1 from public.notice_receipts r where r.profile_id = subject and r.content_version_id = current_id) then
    raise exception using errcode = 'PT409', message = 'notice_acknowledgement_required';
  end if;
  return new;
end;
$$;
create trigger onboarding_collection_notice before insert or update on public.onboarding
for each row execute function or_private.require_collection_notice('onboarding');
create trigger health_collection_notice before insert on public.health_declarations
for each row execute function or_private.require_collection_notice('health');
create trigger media_collection_notice before insert on public.private_media
for each row execute function or_private.require_collection_notice('progress_media');
create trigger metrics_collection_notice before insert on public.progress_metrics
for each row execute function or_private.require_collection_notice('measurement');
create trigger clearance_collection_notice before insert on public.medical_clearances
for each row execute function or_private.require_collection_notice('health');
create trigger pain_collection_notice before insert on public.pain_reports
for each row execute function or_private.require_collection_notice('health');
create trigger chat_collection_notice before insert on public.chat_messages
for each row execute function or_private.require_collection_notice('chat');
create trigger protein_collection_notice before insert on public.protein_entries
for each row execute function or_private.require_collection_notice('measurement');
create trigger nutrition_collection_notice before insert or update on public.nutrition_preferences
for each row execute function or_private.require_collection_notice('measurement');
create trigger checkin_collection_notice before update of status on public.checkins
for each row when (new.status = 'submitted' and old.status is distinct from 'submitted')
execute function or_private.require_collection_notice('checkin');

-- -------------------------------------------------------------- wrappers
-- Definer (not invoker) so anonymous visitors can read published legal pages without
-- usage on or_private; it exposes only approved published documents.
create function public.published_content_v1(p_kind text, p_scope text default null)
returns jsonb language sql stable security definer set search_path = '' as $$ select or_private.published_content(p_kind,p_scope) $$;
create function public.set_purpose_consent_v1(p_request_id uuid, p_purpose text, p_granted boolean, p_notice_version_id uuid default null)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.set_purpose_consent(p_request_id,p_purpose,p_granted,p_notice_version_id) $$;
create function public.my_consents_v1()
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.my_consents() $$;
create function public.acknowledge_notice_v1(p_collection_point text, p_content_version_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.acknowledge_notice(p_collection_point,p_content_version_id) $$;

alter table public.purpose_consents enable row level security;
alter table public.notice_receipts enable row level security;
alter table or_private.contact_suppressions enable row level security;
revoke all on public.purpose_consents, public.notice_receipts, or_private.contact_suppressions from public, anon, authenticated;

revoke all on function or_private.seal_content_version(), or_private.lock_append_only(), or_private.current_consent(uuid,text),
  or_private.may_contact_for(uuid,text), or_private.require_collection_notice()
  from public, anon, authenticated, service_role;
grant execute on function or_private.may_contact_for(uuid,text) to service_role;
revoke all on function public.published_content_v1(text,text) from public;
grant execute on function or_private.published_content(text,text) to authenticated;
grant execute on function public.published_content_v1(text,text) to anon, authenticated;
grant execute on function or_private.set_purpose_consent(uuid,text,boolean,uuid), or_private.my_consents(),
  or_private.acknowledge_notice(text,uuid),
  public.set_purpose_consent_v1(uuid,text,boolean,uuid), public.my_consents_v1(), public.acknowledge_notice_v1(text,uuid)
to authenticated;
