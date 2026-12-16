-- Operator-set temporary first password for an existing, never-activated coach account (13.12.2026).
-- Additive only. The account keeps its id, profile and owner grant; no account is created.
--
-- password_change_required: while true the account may sign in, but the application gives it no data access and
-- shows only the password-change form until the account replaces the temporary password with its own.
alter table auth.users add column if not exists password_change_required boolean not null default false;
grant select(password_change_required), update(password_change_required) on auth.users to or_identity;

-- Run only by the operator workflow (.github/workflows/owner-account.yml) with the admin connection. Refuses an
-- account that already has a password: an activated account is never reset through this path. Every open link of
-- the account (activation or reset) is voided and every session is revoked, so earlier credentials stop working.
create or replace function auth.set_initial_password(account uuid, hash text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if hash !~ '^s1\.[0-9a-f]{32}\.[0-9a-f]{128}$' then raise exception using errcode = '22023', message = 'invalid_hash'; end if;
  perform 1 from auth.users u join public.profiles p on p.id = u.id
   where u.id = account and p.role = 'coach' and u.deleted_at is null
     and (u.banned_until is null or u.banned_until <= now())
   for update of u;
  if not found then raise exception using errcode = '42501', message = 'coach_account_required'; end if;
  if exists (select 1 from auth.users where id = account and password_hash is not null) then
    raise exception using errcode = '55000', message = 'already_activated';
  end if;
  update auth.password_reset_tokens set used_at = now() where user_id = account and used_at is null;
  update auth.sessions set revoked_at = now(), not_after = now() where user_id = account and revoked_at is null;
  update auth.users set password_hash = hash, password_change_required = true,
         email_confirmed_at = coalesce(email_confirmed_at, now())
   where id = account;
end $$;
revoke all on function auth.set_initial_password(uuid, text) from public, anon, authenticated, service_role, or_identity;
