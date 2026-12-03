-- ADR 0001 (B01–B15, E04, E06): owner capability for the single business served
-- by this deployment. Granted only by the operator (service_role), audited, and
-- re-checked on every call. Existing relationship RLS is unchanged.

create table or_private.owner_grants (
  profile_id uuid primary key references public.profiles(id),
  granted_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  check (revoked_at is null or revoked_at >= granted_at)
);
alter table or_private.owner_grants enable row level security;
revoke all on or_private.owner_grants from public, anon, authenticated;

create function or_private.is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select or_private.has_live_session() and exists (
    select 1 from or_private.owner_grants g where g.profile_id = auth.uid() and g.revoked_at is null
  );
$$;

-- Step-up (B15 reauthentication, E06 MFA): the JWT claim and the stored session
-- must both be aal2, and a second factor must have been verified in the last
-- 15 minutes (JWT amr entry). A forged claim on an aal1 session, or an old MFA
-- login, is refused. has_live_session() already validated session_id.
create function or_private.has_step_up()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(or_private.has_live_session(), false)
    and coalesce(auth.jwt()->>'aal','') = 'aal2'
    and exists (
      select 1 from auth.sessions s
      where s.id::text = auth.jwt()->>'session_id' and s.user_id = auth.uid() and s.aal = 'aal2'
    )
    and exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(auth.jwt()->'amr') = 'array' then auth.jwt()->'amr' else '[]'::jsonb end) a
      where a->>'method' in ('totp','webauthn','phone')
        and jsonb_typeof(a->'timestamp') = 'number'
        and to_timestamp((a->>'timestamp')::double precision) >= now() - interval '15 minutes'
        and to_timestamp((a->>'timestamp')::double precision) <= now() + interval '1 minute'
    );
$$;

create function or_private.require_owner(p_step_up boolean)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not or_private.is_owner() then
    raise exception using errcode = '42501', message = 'owner_required';
  end if;
  if p_step_up and not or_private.has_step_up() then
    raise exception using errcode = '42501', message = 'step_up_required';
  end if;
end;
$$;

create function or_private.grant_owner(p_profile_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = p_profile_id) then
    raise exception using errcode = '22023', message = 'profile_unavailable';
  end if;
  insert into or_private.owner_grants as g(profile_id) values (p_profile_id)
    on conflict (profile_id) do update set granted_at = clock_timestamp(), revoked_at = null
    where g.revoked_at is not null;
  if found then perform or_private.audit('owner_granted', null, p_profile_id); end if;
end;
$$;

create function or_private.revoke_owner(p_profile_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update or_private.owner_grants set revoked_at = clock_timestamp()
    where profile_id = p_profile_id and revoked_at is null;
  if found then perform or_private.audit('owner_revoked', null, p_profile_id); end if;
end;
$$;

create function or_private.my_capabilities()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'coach', coalesce(or_private.is_coach(), false),
    'owner', coalesce(or_private.is_owner(), false),
    'step_up', coalesce(or_private.has_step_up(), false)
  );
$$;

create function public.grant_owner_v1(p_profile_id uuid)
returns void language sql security invoker set search_path = '' as $$ select or_private.grant_owner(p_profile_id); $$;
create function public.revoke_owner_v1(p_profile_id uuid)
returns void language sql security invoker set search_path = '' as $$ select or_private.revoke_owner(p_profile_id); $$;
create function public.my_capabilities_v1()
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.my_capabilities(); $$;

revoke all on function or_private.is_owner(), or_private.has_step_up(), or_private.require_owner(boolean),
  or_private.grant_owner(uuid), or_private.revoke_owner(uuid), or_private.my_capabilities()
  from public, anon, authenticated, service_role;
revoke all on function public.grant_owner_v1(uuid), public.revoke_owner_v1(uuid), public.my_capabilities_v1()
  from public, anon, authenticated, service_role;
grant execute on function or_private.is_owner(), or_private.has_step_up(), or_private.require_owner(boolean),
  or_private.my_capabilities() to authenticated;
grant execute on function public.my_capabilities_v1() to authenticated;
grant execute on function or_private.grant_owner(uuid), or_private.revoke_owner(uuid),
  public.grant_owner_v1(uuid), public.revoke_owner_v1(uuid) to service_role;
