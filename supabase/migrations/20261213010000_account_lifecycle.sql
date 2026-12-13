-- Coach account lifecycle (13.12.2026). Additive only: no table, column or row is dropped or rewritten.
--
-- 1. Per-account authenticator (TOTP) factor. Replaces the single OWNER_TOTP_SECRET environment seed, which was
--    exposed in a conversation report: the server no longer reads that seed, so it authorises nothing.
--    The seed is encrypted by the application (AES-256-GCM, key derived from SESSION_SECRET) before it reaches the
--    database; this table never holds a plaintext seed.
create table auth.totp_factors (
  user_id uuid primary key references auth.users(id) on delete cascade,
  secret_box text not null check (secret_box ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
revoke all on auth.totp_factors from public, anon, authenticated, service_role;
grant select, insert, update, delete on auth.totp_factors to or_identity;

-- 2. Email-address change. Takes effect only after the new mailbox proves ownership through a one-use, expiring
--    challenge (only its digest is stored), and only through auth.apply_email_change.
create table auth.email_changes (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  new_email text not null check (new_email = lower(new_email) and length(new_email) between 3 and 254),
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);
create index email_changes_user on auth.email_changes(user_id, created_at desc);
revoke all on auth.email_changes from public, anon, authenticated, service_role;
grant select, insert, update on auth.email_changes to or_identity;

create function auth.apply_email_change(request_id uuid, digest_hex text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c auth.email_changes;
begin
  select * into c from auth.email_changes
   where id = request_id and token_hash = digest_hex and used_at is null and expires_at > now() for update;
  if not found then return null; end if;
  update auth.email_changes set used_at = now() where id = request_id;
  if exists (select 1 from auth.users where lower(email) = c.new_email and id <> c.user_id) then return null; end if;
  update auth.users set email = c.new_email, email_confirmed_at = now()
   where id = c.user_id and deleted_at is null and (banned_until is null or banned_until <= now());
  if not found then return null; end if;
  -- Every other pending challenge for this account (reset, activation, other address changes) dies with the change.
  update auth.email_changes set used_at = now() where user_id = c.user_id and used_at is null;
  update auth.password_reset_tokens set used_at = now() where user_id = c.user_id and used_at is null;
  update auth.sessions set revoked_at = now(), not_after = now() where user_id = c.user_id and revoked_at is null;
  return c.user_id;
end $$;
revoke all on function auth.apply_email_change(uuid, text) from public, anon, authenticated, service_role;
grant execute on function auth.apply_email_change(uuid, text) to or_identity;

-- 3. Operator-issued account link for an existing coach/owner account (no invitation row exists for the owner).
--    Run only by the operator workflow (.github/workflows/owner-account.yml) with the admin connection; no runtime
--    role may execute it. Every earlier unused link of the account is invalidated first, so a link that was ever
--    exposed stops working the moment a fresh one is issued. The address was attested by the operator when the
--    account was provisioned; the link itself is the proof of mailbox possession for delivery by email.
create function auth.issue_account_link(account uuid, request_id uuid, digest_hex text, valid_for interval)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare expires timestamptz := now() + least(valid_for, interval '72 hours');
begin
  if digest_hex !~ '^[0-9a-f]{64}$' then raise exception using errcode = '22023', message = 'invalid_digest'; end if;
  if not exists (select 1 from auth.users u join public.profiles p on p.id = u.id
                 where u.id = account and p.role = 'coach' and u.deleted_at is null
                   and (u.banned_until is null or u.banned_until <= now())) then
    raise exception using errcode = '42501', message = 'coach_account_required';
  end if;
  update auth.password_reset_tokens set used_at = now() where user_id = account and used_at is null;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = account;
  insert into auth.password_reset_tokens(id, user_id, token_hash, expires_at) values (request_id, account, digest_hex, expires);
  return expires;
end $$;
revoke all on function auth.issue_account_link(uuid, uuid, text, interval) from public, anon, authenticated, service_role, or_identity;

-- A previously issued owner activation link was exposed in a report. Void every
-- outstanding link of a current owner once, at deploy; a fresh link is issued
-- only through the operator workflow (.github/workflows/owner-account.yml).
update auth.password_reset_tokens t set used_at = now()
 where t.used_at is null
   and t.user_id in (select g.profile_id from or_private.owner_grants g where g.revoked_at is null);

-- Release publication of approved landing content (versioned, idempotent).
-- Operator only (deploy workflow, admin connection): no runtime role may call it.
-- If the live version already carries exactly this content, nothing changes.
-- Otherwise the draft is replaced and a new immutable version is published on
-- the owner's behalf; the audit row names the operator path explicitly.
create function or_private.release_landing(p_content jsonb, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner uuid; live public.landing_versions; d public.landing_drafts; v public.landing_versions;
  digest text := encode(extensions.digest(convert_to(p_content::text, 'UTF8'), 'sha256'), 'hex');
begin
  perform pg_advisory_xact_lock(hashtextextended('landing_publication', 0));
  select g.profile_id into owner from or_private.owner_grants g where g.revoked_at is null order by g.granted_at limit 1;
  if owner is null then raise exception using errcode = '42501', message = 'owner_required'; end if;
  perform or_private.validate_landing_content(p_content);
  if coalesce(btrim(p_content->'hero'->>'title'), '') = '' then
    raise exception using errcode = '22023', message = 'landing_incomplete';
  end if;
  select lv.* into live from public.landing_state s join public.landing_versions lv on lv.id = s.live_version_id where s.id = 1;
  if found and live.content_sha256 = digest then
    return jsonb_build_object('changed', false, 'version', live.version, 'sha256', digest);
  end if;
  update public.landing_drafts set content = p_content, revision = revision + 1, updated_at = now(), updated_by = owner
    where id = 1 returning * into d;
  insert into public.landing_versions(id, version, content, plans, content_sha256, draft_revision, published_by)
    select p_request_id, coalesce(max(version), 0) + 1, p_content, or_private.landing_plan_projection(p_content), digest, d.revision, owner
      from public.landing_versions
    returning * into v;
  update public.landing_state set live_version_id = v.id, revision = revision + 1, changed_at = now(), changed_by = owner where id = 1;
  perform or_private.audit_details(null, 'landing_released_by_operator', v.id, jsonb_build_object('version', v.version, 'sha256', digest));
  return jsonb_build_object('changed', true, 'version', v.version, 'sha256', digest);
end $$;
revoke all on function or_private.release_landing(jsonb, uuid) from public, anon, authenticated, service_role, or_identity;
