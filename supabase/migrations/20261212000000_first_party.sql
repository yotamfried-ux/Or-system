-- Grant these roles to a dedicated NOINHERIT, NOSUPERUSER, NOBYPASSRLS
-- application login, never use the migration owner at runtime.
create role or_identity nologin;
grant usage on schema auth to or_identity;
grant select(id,email,email_confirmed_at,banned_until,deleted_at) on auth.users to or_identity;
grant insert(id,user_id,aal,not_after,created_at,updated_at),select(id,user_id,not_after,aal),update(not_after) on auth.sessions to or_identity;
create table auth.or_credentials (
  user_id uuid primary key references auth.users on delete cascade,
  password_hash text not null,
  changed_at timestamptz not null default now()
);
create table auth.or_recovery (
  id uuid primary key, user_id uuid not null references auth.users on delete cascade,
  expires_at timestamptz not null, used_at timestamptz, requested_at timestamptz not null default now()
);
create table auth.or_throttle (
  fingerprint text primary key, attempts integer not null, until_at timestamptz not null
);
revoke all on auth.or_credentials,auth.or_recovery,auth.or_throttle from public,anon,authenticated,service_role;
grant select,insert,update,delete on auth.or_credentials,auth.or_recovery,auth.or_throttle to or_identity;
create index or_recovery_user on auth.or_recovery(user_id);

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
