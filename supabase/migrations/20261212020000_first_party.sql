-- Grant these roles to a dedicated NOINHERIT, NOSUPERUSER, NOBYPASSRLS
-- application login, never use the migration owner at runtime.
create role or_identity nologin;
grant usage on schema auth to or_identity;
alter table auth.users add column if not exists raw_user_meta_data jsonb, add column if not exists raw_app_meta_data jsonb;
alter table auth.users alter column password_hash drop not null;
alter table auth.sessions add column if not exists aal text not null default 'aal1', add column if not exists updated_at timestamptz default now();
create unique index auth_users_email_ci on auth.users(lower(email));
grant select(id,email,password_hash,email_confirmed_at,banned_until,deleted_at), update(password_hash) on auth.users to or_identity;
grant insert(id,user_id,aal,not_after,created_at,updated_at),select(id,user_id,not_after,aal,revoked_at),update(not_after,revoked_at) on auth.sessions to or_identity;
create table auth.or_throttle (
  fingerprint text primary key, attempts integer not null, until_at timestamptz not null
);
revoke all on auth.password_reset_tokens,auth.or_throttle from public,anon,authenticated,service_role;
grant select,insert,update,delete on auth.password_reset_tokens,auth.or_throttle to or_identity;


-- Older migration tests put sub and role in the JSON claims only. Both values
-- are set by the server, never by a browser-supplied JWT.
create or replace function auth.uid() returns uuid language sql stable set search_path='' as $$
 select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),auth.jwt()->>'sub')::uuid
$$;
create or replace function auth.role() returns text language sql stable set search_path='' as $$
 select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),auth.jwt()->>'role')
$$;
grant usage on schema auth to authenticated, anon, service_role;
grant execute on function auth.uid(),auth.role(),auth.jwt() to authenticated,anon,service_role;

create or replace function or_private.has_live_session()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id = case when (auth.jwt()->>'session_id') ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
                     then (auth.jwt()->>'session_id')::uuid end
      and s.revoked_at is null and s.user_id = auth.uid() and (s.not_after is null or s.not_after > now())
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
  );
$$;
