-- A browser may be signed in to a coach account and to a trainee account together, each in its own cookie.
-- The sign-in code needs the account's role to know which of the two a new session belongs to.
create function auth.account_role(account uuid)
returns text language sql stable security definer set search_path='' as $$
  select case when p.role::text='coach' then 'coach' else 'trainee' end from public.profiles p where p.id=account
$$;
revoke all on function auth.account_role(uuid) from public;
grant execute on function auth.account_role(uuid) to or_identity;

-- One name per trainee. The full name given on joining (or corrected by the owner) is also the account's name:
-- the greeting, "my account", the calendar, the inbox and the queue all read the account's name.
create function or_private.name_from_onboarding()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if nullif(btrim(new.full_name),'') is not null then
    update public.profiles p set display_name=btrim(left(btrim(new.full_name),120))
      from public.coach_trainees r
      where r.id=new.relationship_id and p.id=r.trainee_id
        and p.display_name is distinct from btrim(left(btrim(new.full_name),120));
  end if;
  return null;
end;
$$;
revoke all on function or_private.name_from_onboarding() from public,anon,authenticated,service_role;
create trigger onboarding_account_name after insert or update of full_name on public.onboarding
  for each row execute function or_private.name_from_onboarding();

update public.profiles p set display_name=btrim(left(btrim(o.full_name),120))
  from public.onboarding o join public.coach_trainees r on r.id=o.relationship_id and r.active
  where p.id=r.trainee_id and nullif(btrim(p.display_name),'') is null and nullif(btrim(o.full_name),'') is not null;

-- And back: a trainee who corrects the name in the account corrects it in the coach's client list too.
create or replace function or_private.set_display_name(p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform or_private.consume_rate('update_profile', 20);
  update public.profiles set display_name=btrim(p_name) where id=auth.uid();
  update public.onboarding o set full_name=btrim(p_name),revision=o.revision+1,updated_at=clock_timestamp()
    from public.coach_trainees r
    where r.id=o.relationship_id and r.active and r.trainee_id=auth.uid()
      and o.full_name is not null and o.full_name<>btrim(p_name);
end;
$$;
