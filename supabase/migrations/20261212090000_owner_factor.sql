alter table auth.sessions add column factor_at timestamptz;
grant select(factor_at) on auth.sessions to or_identity;
create table auth.owner_counters (
  profile_id uuid primary key references auth.users(id) on delete cascade,
  last_counter bigint not null
);
revoke all on auth.owner_counters from public, anon, authenticated, service_role, or_identity;

-- Only the server identity can submit a cryptographically verified counter.
-- Keep the original expiry and revoke the old session on privilege change.
create function auth.rotate_owner_session(previous_id uuid, replacement_id uuid, step bigint)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare original auth.sessions;
begin
  if step is null or abs(step-floor(extract(epoch from now())/30))>1 then return null; end if;
  select s.* into original from auth.sessions s
    join auth.users u on s.user_id=u.id
    join or_private.owner_grants g on g.profile_id=u.id and g.revoked_at is null
    where s.id=previous_id and s.revoked_at is null and s.not_after>now()
      and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now())
    for update of s;
  if not found then return null; end if;
  insert into auth.owner_counters as c values(original.user_id,step)
    on conflict (profile_id) do update set last_counter=step where c.last_counter<step;
  if not found then return null; end if;
  update auth.sessions set revoked_at=now() where id=previous_id;
  insert into auth.sessions(id,user_id,aal,not_after,factor_at)
    values(replacement_id,original.user_id,'aal2',original.not_after,now());
  return original.not_after;
end $$;
revoke all on function auth.rotate_owner_session(uuid,uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function auth.rotate_owner_session(uuid,uuid,bigint) to or_identity;
