-- LP01–LP08 public landing page (V1 §23): owner-only draft, explicit versioned
-- publication with immutable snapshots, unpublish and restore, a public read
-- projection of the live snapshot only, owner-private leads with a narrow
-- server-side intake (service role only, validated, rate limited, idempotent),
-- and landing media readable anonymously only when referenced by the live
-- snapshot. Approved plans are projected from the B05 catalog at publication;
-- a price is shown only when the owner explicitly enables it for that plan.

-- ----------------------------------------------------------------- tables
create table public.landing_drafts (
  id smallint primary key default 1 check (id = 1),
  content jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object' and pg_column_size(content) <= 65536),
  revision integer not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);

create table public.landing_versions (
  id uuid primary key,
  version integer not null unique check (version > 0),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  plans jsonb not null default '[]'::jsonb check (jsonb_typeof(plans) = 'array'),
  content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  draft_revision integer not null check (draft_revision >= 0),
  restored_from integer,
  published_at timestamptz not null default now(),
  published_by uuid not null references public.profiles(id)
);

create table public.landing_state (
  id smallint primary key default 1 check (id = 1),
  live_version_id uuid references public.landing_versions(id),
  revision integer not null default 0 check (revision >= 0),
  changed_at timestamptz not null default now(),
  changed_by uuid references public.profiles(id)
);
insert into public.landing_drafts(id) values (1);
insert into public.landing_state(id) values (1);

create table public.landing_leads (
  id uuid primary key,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  contact_kind text not null check (contact_kind in ('phone','email')),
  contact text not null check (char_length(contact) between 5 and 254),
  plan_code text check (plan_code ~ '^[a-z][a-z0-9_-]{1,63}$'),
  message text check (char_length(message) <= 1000),
  notice_version integer not null check (notice_version > 0),
  landing_version integer,
  status text not null default 'new' check (status in ('new','contacted','closed')),
  close_reason text check (close_reason in ('joined','not_relevant','no_response','duplicate','other')),
  source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  status_changed_at timestamptz,
  check ((status = 'closed') = (close_reason is not null))
);
create index landing_leads_status on public.landing_leads(status, created_at desc, id);
create index landing_leads_source on public.landing_leads(source_hash, created_at desc);

alter table public.landing_drafts enable row level security;
alter table public.landing_versions enable row level security;
alter table public.landing_state enable row level security;
alter table public.landing_leads enable row level security;
revoke all on public.landing_drafts, public.landing_versions, public.landing_state, public.landing_leads
  from public, anon, authenticated;

create function or_private.lock_landing_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = '55000', message = 'published_landing_immutable';
end;
$$;
create trigger landing_versions_immutable before update or delete on public.landing_versions
for each row execute function or_private.lock_landing_version();

-- ------------------------------------------------------------ validation
-- Plain text only (rendered escaped by the client). Unknown keys are rejected.
create function or_private.landing_text_ok(v jsonb, max_len integer, required boolean)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when v is null or jsonb_typeof(v) = 'null' then not required
    when jsonb_typeof(v) <> 'string' then false
    else char_length(btrim(v #>> '{}')) between (case when required then 1 else 0 end) and max_len
      and (v #>> '{}') !~ '[<>]'
  end
$$;

create function or_private.validate_landing_content(c jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  s jsonb; p jsonb; k text;
begin
  if c is null or jsonb_typeof(c) <> 'object' or pg_column_size(c) > 65536
    or exists (select 1 from jsonb_object_keys(c) x where x <> all(array['hero','about','services','plans','contact','seo','photos','sections'])) then
    raise exception using errcode = '22023', message = 'invalid_landing_content';
  end if;
  if c ? 'hero' and (jsonb_typeof(c->'hero') <> 'object'
      or exists (select 1 from jsonb_object_keys(c->'hero') x where x <> all(array['eyebrow','title','subtitle','cta_label']))
      or not or_private.landing_text_ok(c->'hero'->'title', 90, false)
      or not or_private.landing_text_ok(c->'hero'->'eyebrow', 60, false)
      or not or_private.landing_text_ok(c->'hero'->'subtitle', 320, false)
      or not or_private.landing_text_ok(c->'hero'->'cta_label', 40, false)) then
    raise exception using errcode = '22023', message = 'invalid_landing_content';
  end if;
  if c ? 'about' and (jsonb_typeof(c->'about') <> 'object'
      or exists (select 1 from jsonb_object_keys(c->'about') x where x <> all(array['title','body','approach']))
      or not or_private.landing_text_ok(c->'about'->'title', 90, false)
      or not or_private.landing_text_ok(c->'about'->'body', 2400, false)
      or not or_private.landing_text_ok(c->'about'->'approach', 1200, false)) then
    raise exception using errcode = '22023', message = 'invalid_landing_content';
  end if;
  if c ? 'services' then
    if jsonb_typeof(c->'services') <> 'array' or jsonb_array_length(c->'services') > 6 then
      raise exception using errcode = '22023', message = 'invalid_landing_content';
    end if;
    for s in select * from jsonb_array_elements(c->'services') loop
      if jsonb_typeof(s) <> 'object'
        or exists (select 1 from jsonb_object_keys(s) x where x <> all(array['kind','title','body','visible']))
        or (s->>'kind') is null or (s->>'kind') not in ('online','personal','group')
        or not or_private.landing_text_ok(s->'title', 60, true)
        or not or_private.landing_text_ok(s->'body', 500, false)
        or (s ? 'visible' and jsonb_typeof(s->'visible') <> 'boolean') then
        raise exception using errcode = '22023', message = 'invalid_landing_content';
      end if;
    end loop;
  end if;
  if c ? 'plans' then
    if jsonb_typeof(c->'plans') <> 'array' or jsonb_array_length(c->'plans') > 8 then
      raise exception using errcode = '22023', message = 'invalid_landing_content';
    end if;
    for p in select * from jsonb_array_elements(c->'plans') loop
      if jsonb_typeof(p) <> 'object'
        or exists (select 1 from jsonb_object_keys(p) x where x <> all(array['code','show_price','note']))
        or coalesce(p->>'code','') !~ '^[a-z][a-z0-9_-]{1,63}$'
        or (p ? 'show_price' and jsonb_typeof(p->'show_price') <> 'boolean')
        or not or_private.landing_text_ok(p->'note', 200, false) then
        raise exception using errcode = '22023', message = 'invalid_landing_content';
      end if;
    end loop;
  end if;
  if c ? 'contact' and (jsonb_typeof(c->'contact') <> 'object'
      or exists (select 1 from jsonb_object_keys(c->'contact') x where x <> all(array['phone','email','instagram','area','hours']))
      or not or_private.landing_text_ok(c->'contact'->'phone', 20, false)
      or (coalesce(c->'contact'->>'phone','') <> '' and (c->'contact'->>'phone') !~ '^\+?[0-9 -]{7,20}$')
      or not or_private.landing_text_ok(c->'contact'->'email', 254, false)
      or (coalesce(c->'contact'->>'email','') <> '' and (c->'contact'->>'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
      or not or_private.landing_text_ok(c->'contact'->'instagram', 30, false)
      or (coalesce(c->'contact'->>'instagram','') <> '' and (c->'contact'->>'instagram') !~ '^[A-Za-z0-9._]{1,30}$')
      or not or_private.landing_text_ok(c->'contact'->'area', 80, false)
      or not or_private.landing_text_ok(c->'contact'->'hours', 120, false)) then
    raise exception using errcode = '22023', message = 'invalid_landing_content';
  end if;
  if c ? 'seo' and (jsonb_typeof(c->'seo') <> 'object'
      or exists (select 1 from jsonb_object_keys(c->'seo') x where x <> all(array['title','description']))
      or not or_private.landing_text_ok(c->'seo'->'title', 70, false)
      or not or_private.landing_text_ok(c->'seo'->'description', 170, false)) then
    raise exception using errcode = '22023', message = 'invalid_landing_content';
  end if;
  if c ? 'photos' then
    if jsonb_typeof(c->'photos') <> 'array' or jsonb_array_length(c->'photos') > 6 then
      raise exception using errcode = '22023', message = 'invalid_landing_content';
    end if;
    for p in select * from jsonb_array_elements(c->'photos') loop
      if jsonb_typeof(p) <> 'object'
        or exists (select 1 from jsonb_object_keys(p) x where x <> all(array['object','alt','slot']))
        or coalesce(p->>'object','') !~ '^landing/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$'
        or not or_private.landing_text_ok(p->'alt', 160, true)
        or coalesce(p->>'slot','') not in ('hero','about','gallery') then
        raise exception using errcode = '22023', message = 'invalid_landing_content';
      end if;
    end loop;
  end if;
  if c ? 'sections' then
    if jsonb_typeof(c->'sections') <> 'array' or jsonb_array_length(c->'sections') > 6 then
      raise exception using errcode = '22023', message = 'invalid_landing_content';
    end if;
    for k in select jsonb_array_elements_text(c->'sections') loop
      if k not in ('about','services','plans','contact','gallery') then
        raise exception using errcode = '22023', message = 'invalid_landing_content';
      end if;
    end loop;
  end if;
end;
$$;

-- Approved, currently offered plan versions for the requested codes. A price is
-- included only when the owner opted in for that plan (LP02).
create function or_private.landing_plan_projection(c jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.ord), '[]'::jsonb) from (
    select req.ord, jsonb_strip_nulls(jsonb_build_object(
      'code', p.code, 'tier', p.tier, 'title', p.title,
      'contract_months', v.contract_months, 'session_count', v.session_count,
      'renewal', v.renewal, 'freeze_allowed', v.freeze_allowed, 'response_cadence', v.response_cadence,
      'note', nullif(btrim(req.item->>'note'), ''),
      'price_minor', case when coalesce((req.item->>'show_price')::boolean, false) then v.price_minor end,
      'currency', case when coalesce((req.item->>'show_price')::boolean, false) then v.currency end)) j
    from jsonb_array_elements(coalesce(c->'plans','[]'::jsonb)) with ordinality req(item, ord)
    join public.plans p on p.code = req.item->>'code'
    join lateral (
      select * from public.plan_versions pv
      where pv.plan_id = p.id and pv.state = 'published' and pv.available
        and pv.effective_from <= timezone('Asia/Jerusalem', now())::date
        and (pv.effective_until is null or pv.effective_until > timezone('Asia/Jerusalem', now())::date)
      order by pv.effective_from desc, pv.version desc limit 1
    ) v on true
  ) x
$$;

create function or_private.landing_version_json(v public.landing_versions)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('version', v.version, 'content', v.content, 'plans', v.plans,
    'published_at', v.published_at, 'restored_from', v.restored_from)
$$;

-- ------------------------------------------------------------ owner side
create function or_private.landing_admin()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d public.landing_drafts; st public.landing_state; live public.landing_versions;
begin
  perform or_private.require_owner(false);
  select * into d from public.landing_drafts where id = 1;
  select * into st from public.landing_state where id = 1;
  select * into live from public.landing_versions where id = st.live_version_id;
  return jsonb_build_object(
    'draft', jsonb_build_object('content', d.content, 'revision', d.revision, 'updated_at', d.updated_at),
    'state', jsonb_build_object('revision', st.revision, 'changed_at', st.changed_at,
      'live_version', case when live.id is null then null else live.version end,
      'draft_matches_live', live.id is not null and live.content = d.content),
    'history', coalesce((select jsonb_agg(jsonb_build_object('version', v.version, 'published_at', v.published_at,
        'restored_from', v.restored_from, 'live', v.id = st.live_version_id) order by v.version desc)
      from (select * from public.landing_versions order by version desc limit 50) v), '[]'::jsonb),
    'leads_new', (select count(*) from public.landing_leads where status = 'new'));
end;
$$;

create function or_private.save_landing_draft(p_expected_revision integer, p_content jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.landing_drafts;
begin
  perform or_private.require_owner(false);
  perform or_private.validate_landing_content(p_content);
  select * into d from public.landing_drafts where id = 1 for update;
  if p_expected_revision is null or d.revision <> p_expected_revision then
    raise exception using errcode = '40001', message = 'stale_revision';
  end if;
  if d.content = p_content then
    return jsonb_build_object('revision', d.revision, 'updated_at', d.updated_at, 'changed', false);
  end if;
  update public.landing_drafts set content = p_content, revision = revision + 1, updated_at = now(), updated_by = auth.uid()
    where id = 1 returning * into d;
  perform or_private.audit('landing_draft_saved', null, null);
  return jsonb_build_object('revision', d.revision, 'updated_at', d.updated_at, 'changed', true);
end;
$$;

-- Owner preview of the draft with the plan projection it would publish. Never public.
create function or_private.preview_landing()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d public.landing_drafts;
begin
  perform or_private.require_owner(false);
  select * into d from public.landing_drafts where id = 1;
  return jsonb_build_object('content', d.content, 'plans', or_private.landing_plan_projection(d.content),
    'revision', d.revision, 'preview', true);
end;
$$;

create function or_private.publish_landing(p_request_id uuid, p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.landing_drafts; v public.landing_versions; st public.landing_state; next_version integer;
begin
  perform or_private.require_owner(false);
  if p_request_id is null then raise exception using errcode = '22023', message = 'invalid_landing_request'; end if;
  perform pg_advisory_xact_lock(hashtextextended('landing_publication', 0));
  select * into v from public.landing_versions where id = p_request_id;
  if found then
    if v.draft_revision <> p_expected_revision or v.restored_from is not null then
      raise exception using errcode = '23505', message = 'landing_request_conflict';
    end if;
    return or_private.landing_version_json(v);
  end if;
  select * into d from public.landing_drafts where id = 1 for update;
  if p_expected_revision is null or d.revision <> p_expected_revision then
    raise exception using errcode = '40001', message = 'stale_revision';
  end if;
  perform or_private.validate_landing_content(d.content);
  if coalesce(btrim(d.content->'hero'->>'title'), '') = '' then
    raise exception using errcode = '22023', message = 'landing_incomplete';
  end if;
  select coalesce(max(version), 0) + 1 into next_version from public.landing_versions;
  insert into public.landing_versions(id, version, content, plans, content_sha256, draft_revision, published_by)
    values (p_request_id, next_version, d.content, or_private.landing_plan_projection(d.content),
      encode(extensions.digest(convert_to(d.content::text, 'UTF8'), 'sha256'), 'hex'), d.revision, auth.uid())
    returning * into v;
  update public.landing_state set live_version_id = v.id, revision = revision + 1, changed_at = now(), changed_by = auth.uid()
    where id = 1 returning * into st;
  perform or_private.audit('landing_published', null, v.id);
  return or_private.landing_version_json(v);
end;
$$;

create function or_private.unpublish_landing(p_expected_state_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  st public.landing_state;
begin
  perform or_private.require_owner(false);
  perform pg_advisory_xact_lock(hashtextextended('landing_publication', 0));
  select * into st from public.landing_state where id = 1 for update;
  if p_expected_state_revision is null or st.revision <> p_expected_state_revision then
    raise exception using errcode = '40001', message = 'stale_revision';
  end if;
  if st.live_version_id is null then
    return jsonb_build_object('live_version', null, 'revision', st.revision);
  end if;
  update public.landing_state set live_version_id = null, revision = revision + 1, changed_at = now(), changed_by = auth.uid()
    where id = 1 returning * into st;
  perform or_private.audit('landing_unpublished', null, null);
  return jsonb_build_object('live_version', null, 'revision', st.revision);
end;
$$;

-- Restore republishes an earlier snapshot as a new version (history stays
-- append-only) and copies it into the draft so later edits start from it.
create function or_private.restore_landing_version(p_request_id uuid, p_version integer, p_expected_state_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  src public.landing_versions; v public.landing_versions; st public.landing_state; d public.landing_drafts; next_version integer;
begin
  perform or_private.require_owner(false);
  if p_request_id is null or p_version is null then raise exception using errcode = '22023', message = 'invalid_landing_request'; end if;
  perform pg_advisory_xact_lock(hashtextextended('landing_publication', 0));
  select * into v from public.landing_versions where id = p_request_id;
  if found then
    if v.restored_from is distinct from p_version then
      raise exception using errcode = '23505', message = 'landing_request_conflict';
    end if;
    return or_private.landing_version_json(v);
  end if;
  select * into st from public.landing_state where id = 1 for update;
  if p_expected_state_revision is null or st.revision <> p_expected_state_revision then
    raise exception using errcode = '40001', message = 'stale_revision';
  end if;
  select * into src from public.landing_versions where version = p_version;
  if not found then raise exception using errcode = '42501', message = 'landing_version_unavailable'; end if;
  select * into d from public.landing_drafts where id = 1 for update;
  update public.landing_drafts set content = src.content, revision = revision + 1, updated_at = now(), updated_by = auth.uid()
    where id = 1 returning * into d;
  select coalesce(max(version), 0) + 1 into next_version from public.landing_versions;
  insert into public.landing_versions(id, version, content, plans, content_sha256, draft_revision, restored_from, published_by)
    values (p_request_id, next_version, src.content, or_private.landing_plan_projection(src.content), src.content_sha256,
      d.revision, src.version, auth.uid())
    returning * into v;
  update public.landing_state set live_version_id = v.id, revision = revision + 1, changed_at = now(), changed_by = auth.uid()
    where id = 1;
  perform or_private.audit('landing_restored', null, v.id);
  return or_private.landing_version_json(v);
end;
$$;

create function or_private.landing_leads(p_status text, p_offset integer, p_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform or_private.require_owner(false);
  if (p_status is not null and p_status not in ('new','contacted','closed'))
    or coalesce(p_offset, 0) < 0 or coalesce(p_limit, 50) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'invalid_page';
  end if;
  return jsonb_build_object(
    'total', (select count(*) from public.landing_leads where p_status is null or status = p_status),
    'counts', (select jsonb_build_object(
        'new', count(*) filter (where status = 'new'),
        'contacted', count(*) filter (where status = 'contacted'),
        'closed', count(*) filter (where status = 'closed')) from public.landing_leads),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'contact_kind', l.contact_kind,
        'contact', l.contact, 'plan_code', l.plan_code, 'message', l.message, 'status', l.status,
        'close_reason', l.close_reason, 'created_at', l.created_at, 'status_changed_at', l.status_changed_at,
        'landing_version', l.landing_version) order by l.created_at desc, l.id)
      from (select * from public.landing_leads where p_status is null or status = p_status
            order by created_at desc, id limit coalesce(p_limit, 50) offset coalesce(p_offset, 0)) l), '[]'::jsonb));
end;
$$;

create function or_private.set_lead_status(p_lead_id uuid, p_status text, p_close_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.landing_leads;
begin
  perform or_private.require_owner(false);
  if p_status is null or p_status not in ('new','contacted','closed')
    or ((p_status = 'closed') <> (p_close_reason is not null))
    or (p_close_reason is not null and p_close_reason not in ('joined','not_relevant','no_response','duplicate','other')) then
    raise exception using errcode = '22023', message = 'invalid_lead_status';
  end if;
  update public.landing_leads set status = p_status, close_reason = p_close_reason, status_changed_at = now()
    where id = p_lead_id returning * into l;
  if not found then raise exception using errcode = '42501', message = 'lead_unavailable'; end if;
  perform or_private.audit('lead_status_changed', null, l.id);
  return jsonb_build_object('id', l.id, 'status', l.status, 'close_reason', l.close_reason, 'status_changed_at', l.status_changed_at);
end;
$$;

-- ------------------------------------------------------------ public side
create function or_private.landing_page()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select or_private.landing_version_json(v) || jsonb_build_object('published', true)
    from public.landing_state st join public.landing_versions v on v.id = st.live_version_id where st.id = 1),
    jsonb_build_object('published', false))
$$;

-- Lead intake: called only by the server route with the service role, after
-- schema validation; p_source_hash is an HMAC of the client address computed
-- server-side (no raw IP stored). Same id + same payload replays the receipt.
create function or_private.submit_lead(p_lead_id uuid, p_name text, p_contact_kind text, p_contact text,
  p_plan_code text, p_message text, p_notice_version integer, p_source_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.landing_leads; live integer; recent integer;
begin
  if p_lead_id is null or p_name is null or char_length(btrim(p_name)) not between 2 and 80
    or p_contact_kind not in ('phone','email') or p_contact is null
    or (p_contact_kind = 'phone' and p_contact !~ '^\+?[0-9 -]{7,20}$')
    or (p_contact_kind = 'email' and (p_contact !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(p_contact) > 254))
    or (p_message is not null and char_length(p_message) > 1000)
    or p_notice_version is null or p_notice_version < 1
    or p_source_hash is null or p_source_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'invalid_lead';
  end if;
  select * into l from public.landing_leads where id = p_lead_id;
  if found then
    if l.name <> btrim(p_name) or l.contact <> btrim(p_contact) or l.contact_kind <> p_contact_kind
      or l.plan_code is distinct from nullif(p_plan_code, '') or l.message is distinct from nullif(btrim(p_message), '') then
      raise exception using errcode = '23505', message = 'lead_request_conflict';
    end if;
    return jsonb_build_object('id', l.id, 'received_at', l.created_at, 'replayed', true);
  end if;
  select v.version into live from public.landing_state st join public.landing_versions v on v.id = st.live_version_id where st.id = 1;
  if live is null then raise exception using errcode = '42501', message = 'landing_unpublished'; end if;
  select count(*) into recent from public.landing_leads where source_hash = p_source_hash and created_at > now() - interval '1 hour';
  if recent >= 5 then raise exception using errcode = 'PT429', message = 'rate_limited'; end if;
  insert into public.landing_leads(id, name, contact_kind, contact, plan_code, message, notice_version, landing_version, source_hash)
    values (p_lead_id, btrim(p_name), p_contact_kind, btrim(p_contact), nullif(p_plan_code, ''), nullif(btrim(p_message), ''),
      p_notice_version, live, p_source_hash)
    returning * into l;
  return jsonb_build_object('id', l.id, 'received_at', l.created_at, 'replayed', false);
end;
$$;

-- ------------------------------------------------------------ storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('landing-media', 'landing-media', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create function or_private.landing_object_is_live(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.landing_state st join public.landing_versions v on v.id = st.live_version_id,
      jsonb_array_elements(coalesce(v.content->'photos', '[]'::jsonb)) ph
    where st.id = 1 and ph->>'object' = p_name)
$$;

create policy landing_media_owner_write on storage.objects for insert to authenticated
  with check (bucket_id = 'landing-media' and name ~ '^landing/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$' and or_private.is_owner());
create policy landing_media_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'landing-media' and or_private.is_owner());
create policy landing_media_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'landing-media' and or_private.is_owner() and not or_private.landing_object_is_live(name));
-- Visitors never read the bucket directly: the server route serves an object only
-- after confirming it is referenced by the live snapshot (landing_page_v1).

-- ------------------------------------------------------------ wrappers
create function public.landing_admin_v1()
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.landing_admin() $$;
create function public.save_landing_draft_v1(p_expected_revision integer, p_content jsonb)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.save_landing_draft(p_expected_revision, p_content) $$;
create function public.preview_landing_v1()
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.preview_landing() $$;
create function public.publish_landing_v1(p_request_id uuid, p_expected_revision integer)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.publish_landing(p_request_id, p_expected_revision) $$;
create function public.unpublish_landing_v1(p_expected_state_revision integer)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.unpublish_landing(p_expected_state_revision) $$;
create function public.restore_landing_version_v1(p_request_id uuid, p_version integer, p_expected_state_revision integer)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.restore_landing_version(p_request_id, p_version, p_expected_state_revision) $$;
create function public.landing_leads_v1(p_status text default null, p_offset integer default 0, p_limit integer default 50)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.landing_leads(p_status, p_offset, p_limit) $$;
create function public.set_lead_status_v1(p_lead_id uuid, p_status text, p_close_reason text default null)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.set_lead_status(p_lead_id, p_status, p_close_reason) $$;
-- Definer like published_content_v1: visitors have no access to or_private.
create function public.landing_page_v1()
returns jsonb language sql stable security definer set search_path = '' as $$ select or_private.landing_page() $$;
create function public.submit_lead_v1(p_lead_id uuid, p_name text, p_contact_kind text, p_contact text,
  p_plan_code text, p_message text, p_notice_version integer, p_source_hash text)
returns jsonb language sql security invoker set search_path = '' as $$
  select or_private.submit_lead(p_lead_id, p_name, p_contact_kind, p_contact, p_plan_code, p_message, p_notice_version, p_source_hash) $$;

revoke all on function or_private.lock_landing_version(), or_private.landing_text_ok(jsonb,integer,boolean),
  or_private.validate_landing_content(jsonb), or_private.landing_plan_projection(jsonb),
  or_private.landing_version_json(public.landing_versions), or_private.landing_admin(),
  or_private.save_landing_draft(integer,jsonb), or_private.preview_landing(), or_private.publish_landing(uuid,integer),
  or_private.unpublish_landing(integer), or_private.restore_landing_version(uuid,integer,integer),
  or_private.landing_leads(text,integer,integer), or_private.set_lead_status(uuid,text,text), or_private.landing_page(),
  or_private.submit_lead(uuid,text,text,text,text,text,integer,text), or_private.landing_object_is_live(text)
  from public, anon, authenticated, service_role;
revoke all on function public.landing_admin_v1(), public.save_landing_draft_v1(integer,jsonb), public.preview_landing_v1(),
  public.publish_landing_v1(uuid,integer), public.unpublish_landing_v1(integer), public.restore_landing_version_v1(uuid,integer,integer),
  public.landing_leads_v1(text,integer,integer), public.set_lead_status_v1(uuid,text,text), public.landing_page_v1(),
  public.submit_lead_v1(uuid,text,text,text,text,text,integer,text)
  from public, anon, authenticated, service_role;

grant execute on function or_private.landing_text_ok(jsonb,integer,boolean), or_private.validate_landing_content(jsonb),
  or_private.landing_plan_projection(jsonb), or_private.landing_version_json(public.landing_versions),
  or_private.landing_admin(), or_private.save_landing_draft(integer,jsonb), or_private.preview_landing(),
  or_private.publish_landing(uuid,integer), or_private.unpublish_landing(integer),
  or_private.restore_landing_version(uuid,integer,integer), or_private.landing_leads(text,integer,integer),
  or_private.set_lead_status(uuid,text,text) to authenticated;
grant execute on function public.landing_admin_v1(), public.save_landing_draft_v1(integer,jsonb), public.preview_landing_v1(),
  public.publish_landing_v1(uuid,integer), public.unpublish_landing_v1(integer), public.restore_landing_version_v1(uuid,integer,integer),
  public.landing_leads_v1(text,integer,integer), public.set_lead_status_v1(uuid,text,text) to authenticated;
-- Public projection (LP01/LP08): anonymous and signed-in visitors read only the live snapshot.
grant execute on function public.landing_page_v1() to anon, authenticated;
-- Owner storage delete policy evaluates this.
grant execute on function or_private.landing_object_is_live(text) to authenticated;
-- Lead intake only through the server route (service role).
grant execute on function or_private.submit_lead(uuid,text,text,text,text,text,integer,text) to service_role;
grant execute on function public.submit_lead_v1(uuid,text,text,text,text,text,integer,text) to service_role;
