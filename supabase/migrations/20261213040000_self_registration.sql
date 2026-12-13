-- Self-service trainee registration, service-entitlement boundary, temporary-password expiry and trainee
-- sign-in second factor (13.12.2026). Additive and backward-compatible with the previous production revision:
-- no table, column or row is dropped; existing relationships are classified 'invitation' (their current meaning).
--
-- Public registration is OFF unless the application gate (PUBLIC_REGISTRATION=on + configured email delivery) is
-- open AND the database finds exactly one active owner coach AND an approved, published privacy notice. A pending
-- registration grants nothing: the account, trainee profile and relationship exist only after the mailbox proves
-- ownership through a single-use, expiring link. Only the digest of that link is stored.

-- ---------------------------------------------------------------- 1. relationship origin
alter table public.coach_trainees add column if not exists origin text not null default 'invitation'
  check (origin in ('invitation','self_registration'));

-- ---------------------------------------------------------------- 2. temporary password expiry
alter table auth.users add column if not exists password_expires_at timestamptz;
grant select(password_expires_at) on auth.users to or_identity;
-- A temporary password already issued before this release keeps working for a grace period instead of
-- being cut off at deploy (the owner may be mid-handover). Later issues expire after 72 hours.
update auth.users set password_expires_at = now() + interval '7 days'
 where password_change_required and password_expires_at is null;
-- Replacing the password always clears the expiry.
create function auth.clear_temporary_expiry() returns trigger language plpgsql set search_path = '' as $$
begin
  if not new.password_change_required then new.password_expires_at := null; end if;
  return new;
end $$;
create trigger clear_temporary_expiry before update of password_hash, password_change_required on auth.users
for each row execute function auth.clear_temporary_expiry();

-- Same contract as before, plus: the temporary password expires after 72 hours, and an operator may replace a
-- temporary password that expired unused (an account with a password of its own is still refused).
create or replace function auth.set_initial_password(account uuid, hash text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if hash !~ '^s1\.[0-9a-f]{32}\.[0-9a-f]{128}$' then raise exception using errcode = '22023', message = 'invalid_hash'; end if;
  perform 1 from auth.users u join public.profiles p on p.id = u.id
   where u.id = account and p.role = 'coach' and u.deleted_at is null
     and (u.banned_until is null or u.banned_until <= now())
   for update of u;
  if not found then raise exception using errcode = '42501', message = 'coach_account_required'; end if;
  if exists (select 1 from auth.users where id = account and password_hash is not null
              and not (password_change_required and password_expires_at is not null and password_expires_at <= now())) then
    raise exception using errcode = '55000', message = 'already_activated';
  end if;
  update auth.password_reset_tokens set used_at = now() where user_id = account and used_at is null;
  update auth.sessions set revoked_at = now(), not_after = now() where user_id = account and revoked_at is null;
  update auth.users set password_hash = hash, password_change_required = true,
         password_expires_at = now() + interval '72 hours',
         email_confirmed_at = coalesce(email_confirmed_at, now())
   where id = account;
end $$;
revoke all on function auth.set_initial_password(uuid, text) from public, anon, authenticated, service_role, or_identity;

-- ---------------------------------------------------------------- 3. pending registrations
create table auth.registrations (
  id uuid primary key,
  email text not null check (email = lower(btrim(email)) and char_length(email) between 3 and 254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  display_name text not null check (char_length(btrim(display_name)) between 2 and 120),
  password_hash text not null check (password_hash ~ '^s1\.[0-9a-f]{32}\.[0-9a-f]{128}$'),
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  privacy_notice_id uuid not null references public.content_versions(id),
  coach_id uuid not null references public.profiles(id),
  expires_at timestamptz not null,
  delivered_at timestamptz,
  used_at timestamptz,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index registrations_email on auth.registrations(email, created_at desc);
revoke all on auth.registrations from public, anon, authenticated, service_role;
grant select(id, email, display_name, expires_at, delivered_at, used_at) , update(delivered_at) on auth.registrations to or_identity;

-- The single coaching business served by this deployment: exactly one active owner grant on a coach profile.
-- Ambiguity (zero or several owners) closes registration rather than guessing.
create function auth.registration_coach() returns uuid language sql stable security definer set search_path = '' as $$
  select case when count(*) = 1 then (array_agg(g.profile_id))[1] end
    from or_private.owner_grants g join public.profiles p on p.id = g.profile_id and p.role = 'coach'
    join auth.users u on u.id = g.profile_id and u.deleted_at is null
   where g.revoked_at is null
$$;

create function auth.registration_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'coach', auth.registration_coach() is not null,
    'privacy_notice_id', or_private.published_content('privacy_notice', null)->>'id')
$$;

-- Queue a registration. Returns 'queued' (a verification link is pending), 'exists' (an account already uses
-- this address: the caller sends a neutral notice instead), 'limited' or 'unavailable'. The caller always shows
-- the same answer to the visitor, so the result never reveals whether an address has an account.
create function auth.begin_registration(request_id uuid, mail text, name text, hash text, digest_hex text, notice uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare coach uuid := auth.registration_coach(); normalized text := lower(btrim(mail));
begin
  delete from auth.registrations where used_at is not null and created_at < now() - interval '30 days'
     or (used_at is null and expires_at < now() - interval '7 days');
  if coach is null or notice is null or notice is distinct from (or_private.published_content('privacy_notice', null)->>'id')::uuid then
    return 'unavailable';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('registration:' || normalized, 0));
  if exists (select 1 from auth.users u where lower(u.email) = normalized
              and (u.password_hash is not null or u.email_confirmed_at is not null or u.deleted_at is not null)) then
    return 'exists';
  end if;
  if (select count(*) from auth.registrations r where r.email = normalized and r.created_at > now() - interval '24 hours') >= 5 then
    return 'limited';
  end if;
  update auth.registrations set used_at = now() where email = normalized and used_at is null;
  insert into auth.registrations(id, email, display_name, password_hash, token_hash, privacy_notice_id, coach_id, expires_at)
    values (request_id, normalized, btrim(name), hash, digest_hex, notice, coach, now() + interval '24 hours');
  return 'queued';
end $$;

-- New link for the latest unused registration of the address (same name and password). Earlier links stop working.
create function auth.resend_registration(request_id uuid, mail text, digest_hex text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare r auth.registrations; normalized text := lower(btrim(mail));
begin
  perform pg_advisory_xact_lock(hashtextextended('registration:' || normalized, 0));
  select * into r from auth.registrations where email = normalized and used_at is null
     and created_at > now() - interval '7 days' order by created_at desc limit 1 for update;
  if not found or auth.registration_coach() is distinct from r.coach_id
     or (select count(*) from auth.registrations x where x.email = normalized and x.created_at > now() - interval '24 hours') >= 5 then
    return false;
  end if;
  update auth.registrations set used_at = now() where email = normalized and used_at is null;
  insert into auth.registrations(id, email, display_name, password_hash, token_hash, privacy_notice_id, coach_id, expires_at)
    values (request_id, r.email, r.display_name, r.password_hash, digest_hex, r.privacy_notice_id, r.coach_id, now() + interval '24 hours');
  return true;
end $$;

-- Verify the mailbox and create the account in one transaction: user (verified), trainee profile with the chosen
-- name, an onboarding relationship with the coaching business (origin self_registration, no membership, so no paid
-- service), the privacy-notice receipt, and a first session. Returns the new user id, or null for an expired,
-- reused or unknown link, an address that already has an account, or a business that is no longer unambiguous.
create function auth.complete_registration(request_id uuid, digest_hex text, session_id uuid, ttl_seconds integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r auth.registrations; account uuid; existing auth.users; rel uuid; mail text;
begin
  -- Serialize per address before locking any registration row (same order as begin/resend), so two links for one
  -- address verified at once queue instead of deadlocking; the later one then finds its link already voided.
  select g.email into mail from auth.registrations g where g.id = request_id;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('registration:' || mail, 0));
  select * into r from auth.registrations
   where id = request_id and token_hash = digest_hex and used_at is null and expires_at > now() for update;
  if not found then return null; end if;
  update auth.registrations set used_at = now() where id = r.id;
  if auth.registration_coach() is distinct from r.coach_id then return null; end if;
  select * into existing from auth.users u where lower(u.email) = r.email for update;
  if found then
    -- Only an untouched invitation placeholder (no password, never verified) may be completed here.
    if existing.password_hash is not null or existing.email_confirmed_at is not null or existing.deleted_at is not null
       or (existing.banned_until is not null and existing.banned_until > now())
       or exists (select 1 from public.profiles p where p.id = existing.id and p.role <> 'trainee') then
      return null;
    end if;
    update auth.users set password_hash = r.password_hash, email_confirmed_at = now() where id = existing.id;
    account := existing.id;
  else
    begin
      insert into auth.users(email, password_hash, email_confirmed_at) values (r.email, r.password_hash, now()) returning id into account;
    exception when unique_violation then
      return null;
    end;
  end if;
  insert into public.profiles(id) values (account) on conflict do nothing;
  update public.profiles set display_name = btrim(r.display_name) where id = account and role = 'trainee';
  if not found then raise exception using errcode = '42501', message = 'trainee_profile_required'; end if;
  insert into public.coach_trainees(coach_id, trainee_id, origin) values (r.coach_id, account, 'self_registration')
    on conflict (coach_id, trainee_id) do nothing returning id into rel;
  insert into public.notice_receipts(profile_id, content_version_id, collection_point)
    values (account, r.privacy_notice_id, 'registration') on conflict do nothing;
  update auth.registrations set used_at = now(), user_id = case when id = r.id then account else user_id end
   where email = r.email and (used_at is null or id = r.id);
  update auth.password_reset_tokens set used_at = now() where user_id = account and used_at is null;
  insert into auth.sessions(id, user_id, aal, not_after, created_at, updated_at)
    values (session_id, account, 'aal1', now() + make_interval(secs => least(greatest(ttl_seconds, 60), 8*3600)), now(), now());
  insert into or_private.audit_events(actor_id, action, relationship_id, subject_id)
    values (account, 'self_registration_completed', rel, r.id);
  return account;
end $$;

revoke all on function auth.registration_coach(), auth.registration_status(),
  auth.begin_registration(uuid, text, text, text, text, uuid), auth.resend_registration(uuid, text, text),
  auth.complete_registration(uuid, text, uuid, integer), auth.clear_temporary_expiry()
  from public, anon, authenticated, service_role;
grant execute on function auth.registration_status(), auth.begin_registration(uuid, text, text, text, text, uuid),
  auth.resend_registration(uuid, text, text), auth.complete_registration(uuid, text, uuid, integer) to or_identity;

-- ---------------------------------------------------------------- 4. service entitlement
-- A user account and an onboarding relationship are not a paid service. Invitation relationships keep their
-- existing meaning (Or chose to coach them). A self-registered trainee is entitled only while an active membership
-- that Or started covers today. Future payment automation grants entitlement only by creating that membership.
create function or_private.service_entitled(p_relationship_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.coach_trainees r where r.id = p_relationship_id and r.active
      and (r.origin = 'invitation' or exists (
        select 1 from public.memberships m where m.relationship_id = r.id and m.status = 'active'
          and m.starts_on <= or_private.today() and m.ends_on > or_private.today())))
$$;

create function or_private.service_access(p_relationship_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r public.coach_trainees;
begin
  if not coalesce(or_private.can_access(p_relationship_id), false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  select * into r from public.coach_trainees where id = p_relationship_id;
  return jsonb_build_object(
    'origin', r.origin,
    'entitled', or_private.service_entitled(p_relationship_id),
    'membership_tier', (select m.tier from public.memberships m where m.relationship_id = r.id and m.status = 'active'
                          and m.ends_on > or_private.today() order by m.starts_on desc limit 1),
    'onboarding_completed', exists (select 1 from public.onboarding o where o.relationship_id = r.id and o.completed_at is not null));
end $$;
create function public.service_access_v1(p_relationship_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select or_private.service_access(p_relationship_id) $$;

-- Coaching-service writes by the trainee of a relationship without entitlement are refused in the database,
-- whatever route or client sends them. The coach is never blocked.
create function or_private.require_service_entitlement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.coach_trainees r where r.id = new.relationship_id and r.trainee_id = auth.uid())
     and not or_private.service_entitled(new.relationship_id) then
    raise exception using errcode = 'PT403', message = 'service_entitlement_required';
  end if;
  return new;
end $$;
create trigger chat_service_entitlement before insert on public.chat_messages
for each row execute function or_private.require_service_entitlement();
create trigger media_service_entitlement before insert on public.private_media
for each row execute function or_private.require_service_entitlement();
create trigger metrics_service_entitlement before insert on public.progress_metrics
for each row execute function or_private.require_service_entitlement();
create trigger protein_service_entitlement before insert on public.protein_entries
for each row execute function or_private.require_service_entitlement();
create trigger pain_service_entitlement before insert on public.pain_reports
for each row execute function or_private.require_service_entitlement();

-- Or is told once, when a self-registered trainee finishes onboarding and a professional decision is needed.
create function or_private.notify_self_registration_ready() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.coach_trainees;
begin
  if new.completed_at is null or (tg_op = 'UPDATE' and old.completed_at is not null) then return new; end if;
  select * into r from public.coach_trainees where id = new.relationship_id;
  if r.origin = 'self_registration' and not or_private.service_entitled(r.id) then
    perform or_private.notify(r.coach_id, r.id, 'self_signup_ready', r.id::text, 'attention');
  end if;
  return new;
end $$;
create trigger self_registration_ready after insert or update of completed_at on public.onboarding
for each row execute function or_private.notify_self_registration_ready();

revoke all on function or_private.service_entitled(uuid), or_private.service_access(uuid), public.service_access_v1(uuid),
  or_private.require_service_entitlement(), or_private.notify_self_registration_ready()
  from public, anon, authenticated, service_role;
grant execute on function or_private.service_entitled(uuid), or_private.service_access(uuid), public.service_access_v1(uuid) to authenticated;

-- ---------------------------------------------------------------- 5. trainee sign-in second factor
-- A trainee who enrolled an authenticator signs in with password + code. The password step creates a 5-minute
-- 'mfa_pending' session that authorises nothing (every check requires aal1/aal2); the code step replaces it.
create function auth.complete_factor_login(pending_id uuid, replacement_id uuid, step bigint, ttl_seconds integer)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare original auth.sessions; expires timestamptz := now() + make_interval(secs => least(greatest(ttl_seconds, 60), 8*3600));
begin
  if step is null or abs(step - floor(extract(epoch from now()) / 30)) > 1 then return null; end if;
  select s.* into original from auth.sessions s join auth.users u on u.id = s.user_id
   where s.id = pending_id and s.aal = 'mfa_pending' and s.revoked_at is null and s.not_after > now()
     and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
   for update of s;
  if not found then return null; end if;
  insert into auth.owner_counters as c values (original.user_id, step)
    on conflict (profile_id) do update set last_counter = step where c.last_counter < step;
  if not found then return null; end if;
  update auth.sessions set revoked_at = now(), not_after = now() where id = pending_id;
  insert into auth.sessions(id, user_id, aal, not_after, created_at, updated_at)
    values (replacement_id, original.user_id, 'aal1', expires, now(), now());
  return expires;
end $$;
revoke all on function auth.complete_factor_login(uuid, uuid, bigint, integer) from public, anon, authenticated, service_role;
grant execute on function auth.complete_factor_login(uuid, uuid, bigint, integer) to or_identity;

-- Role-dependent checks for the server identity (which cannot read profiles): only trainee accounts use the
-- sign-in second factor and may remove their own authenticator; the owner's step-up factor is unchanged.
create function auth.requires_login_factor(account uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.totp_factors f join public.profiles p on p.id = f.user_id
                 where f.user_id = account and f.confirmed_at is not null and p.role = 'trainee')
$$;
create function auth.remove_trainee_factor(account uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.totp_factors f using public.profiles p where f.user_id = account and p.id = f.user_id and p.role = 'trainee';
  return found;
end $$;
revoke all on function auth.requires_login_factor(uuid), auth.remove_trainee_factor(uuid) from public, anon, authenticated, service_role;
grant execute on function auth.requires_login_factor(uuid), auth.remove_trainee_factor(uuid) to or_identity;
