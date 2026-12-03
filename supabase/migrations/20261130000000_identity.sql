create schema or_private;
revoke all on schema or_private from public;
grant usage on schema or_private to authenticated, service_role;

-- Scope the Data API to explicit grants in migrations written by this role.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;

create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'trainee' check (role in ('coach','trainee')),
  display_name text check (char_length(btrim(display_name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.coach_trainees (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles(id),
  trainee_id uuid not null references public.profiles(id),
  active boolean not null default true,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (coach_id, trainee_id),
  check (coach_id <> trainee_id),
  check (active = (closed_at is null))
);
create index coach_trainees_trainee_idx on public.coach_trainees(trainee_id) where active;

create table or_private.invitations (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles(id),
  email_digest bytea not null,
  token_digest bytea not null unique,
  expires_at timestamptz not null,
  relationship_id uuid references public.coach_trainees(id),
  accepted_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index invitations_coach_idx on or_private.invitations(coach_id, created_at);

create table or_private.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  relationship_id uuid,
  action text not null,
  subject_id uuid,
  recorded_at timestamptz not null default now()
);

create table or_private.rate_windows (
  actor_id uuid not null,
  action text not null,
  window_start timestamptz not null,
  used integer not null,
  primary key (actor_id, action)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id),
  relationship_id uuid not null references public.coach_trainees(id),
  kind text not null check (kind ~ '^[a-z][a-z0-9_]{1,63}$'),
  dedupe_key text not null check (char_length(dedupe_key) between 1 and 240),
  urgency text not null check (urgency in ('normal','attention','urgent')),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique(recipient_id, relationship_id, kind, dedupe_key)
);
create index notifications_inbox_idx on public.notifications(recipient_id, created_at desc, id);

create table or_private.job_runs (
  job text primary key check (job in ('membership','engagement','media_deletion')),
  attempted_at timestamptz not null,
  succeeded_at timestamptz,
  outcome text not null check (outcome in ('succeeded','failed'))
);

alter table public.profiles enable row level security;
alter table public.coach_trainees enable row level security;
alter table public.notifications enable row level security;
alter table or_private.invitations enable row level security;
alter table or_private.audit_events enable row level security;
alter table or_private.rate_windows enable row level security;
alter table or_private.job_runs enable row level security;

create function or_private.has_live_session()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id = case when (auth.jwt()->>'session_id') ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
                     then (auth.jwt()->>'session_id')::uuid end
      and s.user_id = auth.uid() and (s.not_after is null or s.not_after > now())
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
  );
$$;

create function or_private.is_coach()
returns boolean language sql stable security definer set search_path = '' as $$
  select or_private.has_live_session()
    and exists (select 1 from public.profiles where id=auth.uid() and role='coach');
$$;

create function or_private.can_access(relationship_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select or_private.has_live_session() and exists (
    select 1 from public.coach_trainees r
    where r.id=relationship_id and r.active and auth.uid() in (r.coach_id,r.trainee_id)
  );
$$;

create function or_private.is_relationship_coach(relationship_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select or_private.is_coach() and exists (
    select 1 from public.coach_trainees r where r.id=relationship_id and r.active and r.coach_id=auth.uid()
  );
$$;

create function or_private.create_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger create_or_profile after insert on auth.users
for each row execute function or_private.create_profile();
insert into public.profiles(id) select id from auth.users on conflict do nothing;

create function or_private.audit(action text, relationship_id uuid, subject_id uuid)
returns void language sql security definer set search_path = '' as $$
  insert into or_private.audit_events(actor_id,action,relationship_id,subject_id)
  values (auth.uid(),action,relationship_id,subject_id);
$$;

create function or_private.consume_rate(action text, maximum integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  hits integer;
  bucket timestamptz := date_trunc('minute', clock_timestamp());
begin
  if not or_private.has_live_session() then
    raise exception using errcode='42501', message='login_required';
  end if;
  insert into or_private.rate_windows as w (actor_id, action, window_start, used)
    values (auth.uid(), action, bucket, 1)
    on conflict on constraint rate_windows_pkey do update
      set window_start=excluded.window_start,
          used=case when w.window_start=excluded.window_start then w.used+1 else 1 end
    returning used into hits;
  if hits>maximum then
    raise exception using errcode='PT429', message='rate_limited';
  end if;
end;
$$;

create function or_private.notify(
  recipient_id uuid, relationship_id uuid, kind text, dedupe_key text, urgency text default 'normal'
)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications(recipient_id,relationship_id,kind,dedupe_key,urgency)
  select $1,$2,$3,$4,$5 from public.coach_trainees r
  where r.id=$2 and r.active and $1 in (r.coach_id, r.trainee_id)
  on conflict do nothing;
$$;

create function or_private.create_invitation(p_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  normalized text := lower(btrim(p_email));
  token text := encode(extensions.gen_random_bytes(32), 'hex');
  invitation_id uuid;
  expiry timestamptz := now() + interval '7 days';
begin
  if not or_private.is_coach() then
    raise exception using errcode='42501', message='coach_required';
  end if;
  if normalized is null or char_length(normalized)>254 or normalized !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception using errcode='22023', message='invalid_email';
  end if;
  perform or_private.consume_rate('create_invitation', 10);
  insert into or_private.invitations(coach_id,email_digest,token_digest,expires_at,created_at)
    values (auth.uid(),extensions.digest(normalized,'sha256'),extensions.digest(token,'sha256'),expiry,clock_timestamp())
    returning id into invitation_id;
  perform or_private.audit('invitation_created',null,invitation_id);
  return jsonb_build_object('id',invitation_id,'token',token,'expires_at',expiry);
end;
$$;

create function or_private.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  invitation or_private.invitations%rowtype;
  relationship uuid;
  verified_email text;
begin
  if not or_private.has_live_session() then
    raise exception using errcode='42501', message='login_required';
  end if;
  select lower(btrim(u.email)) into verified_email from auth.users u
    join public.profiles p on p.id=u.id
    where u.id=auth.uid() and u.email_confirmed_at is not null and p.role='trainee';
  if verified_email is null or p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception using errcode='42501', message='invitation_unavailable';
  end if;
  select * into invitation from or_private.invitations
    where token_digest=extensions.digest(p_token,'sha256') for update;
  if not found or invitation.email_digest<>extensions.digest(verified_email,'sha256') then
    raise exception using errcode='42501', message='invitation_unavailable';
  end if;
  if invitation.accepted_by=auth.uid() then
    return invitation.relationship_id;
  end if;
  if invitation.accepted_by is not null or invitation.expires_at <= now() or not exists (
    select 1 from public.profiles where id=invitation.coach_id and role='coach'
  ) then
    raise exception using errcode='42501', message='invitation_unavailable';
  end if;
  insert into public.coach_trainees as existing(coach_id,trainee_id) values(invitation.coach_id,auth.uid())
    on conflict (coach_id,trainee_id) do update set active=true, closed_at=null
      where existing.active or existing.closed_at < invitation.created_at
    returning id into relationship;
  if relationship is null then
    raise exception using errcode='42501', message='invitation_unavailable';
  end if;
  update or_private.invitations set relationship_id=relationship,accepted_by=auth.uid() where id=invitation.id;
  perform or_private.audit('invitation_accepted',relationship,invitation.id);
  return relationship;
end;
$$;

create function or_private.close_relationship(p_relationship_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not or_private.can_access(p_relationship_id) then
    raise exception using errcode='42501', message='relationship_unavailable';
  end if;
  update public.coach_trainees set active=false, closed_at=clock_timestamp() where id=p_relationship_id and active;
  if found then perform or_private.audit('relationship_closed',p_relationship_id,p_relationship_id); end if;
end;
$$;

create function or_private.set_display_name(p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform or_private.consume_rate('update_profile', 20);
  update public.profiles set display_name=btrim(p_name) where id=auth.uid();
end;
$$;

create function or_private.mark_notification_read(p_notification_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.notifications set read_at=coalesce(read_at,now())
    where id=p_notification_id and recipient_id=auth.uid() and or_private.can_access(relationship_id);
  if not found then raise exception using errcode='42501', message='notification_unavailable'; end if;
end;
$$;

create function or_private.record_job_run(p_job text, p_ok boolean, p_attempted_at timestamptz)
returns void language sql security definer set search_path = '' as $$
  insert into or_private.job_runs as current(job,attempted_at,succeeded_at,outcome)
  values (p_job,p_attempted_at,case when p_ok then p_attempted_at end,case when p_ok then 'succeeded' else 'failed' end)
  on conflict (job) do update
    set attempted_at=greatest(current.attempted_at,excluded.attempted_at),
        succeeded_at=greatest(current.succeeded_at,excluded.succeeded_at),
        outcome=case when excluded.attempted_at >= current.attempted_at then excluded.outcome else current.outcome end;
$$;

create function public.create_invitation_v1(p_email text)
returns jsonb language sql security invoker set search_path = '' as $$
  select or_private.create_invitation(p_email);
$$;
create function public.accept_invitation_v1(p_token text)
returns uuid language sql security invoker set search_path = '' as $$
  select or_private.accept_invitation(p_token);
$$;
create function public.close_relationship_v1(p_relationship_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select or_private.close_relationship(p_relationship_id);
$$;
create function public.set_display_name_v1(p_name text)
returns void language sql security invoker set search_path = '' as $$
  select or_private.set_display_name(p_name);
$$;
create function public.mark_notification_read_v1(p_notification_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select or_private.mark_notification_read(p_notification_id);
$$;
create function public.record_job_run_v1(p_job text,p_ok boolean,p_attempted_at timestamptz)
returns void language sql security invoker set search_path = '' as $$
  select or_private.record_job_run(p_job,p_ok,p_attempted_at);
$$;

revoke all on function or_private.create_profile(),or_private.audit(text,uuid,uuid),or_private.notify(uuid,uuid,text,text,text)
  from public, anon, authenticated, service_role;
grant execute on function or_private.has_live_session(),or_private.is_coach(),or_private.can_access(uuid),
  or_private.is_relationship_coach(uuid),or_private.create_invitation(text),or_private.accept_invitation(text),
  or_private.close_relationship(uuid),or_private.set_display_name(text),or_private.mark_notification_read(uuid) to authenticated;
grant execute on function public.create_invitation_v1(text),public.accept_invitation_v1(text),public.close_relationship_v1(uuid),
  public.set_display_name_v1(text),public.mark_notification_read_v1(uuid) to authenticated;
grant execute on function or_private.record_job_run(text,boolean,timestamptz),public.record_job_run_v1(text,boolean,timestamptz) to service_role;

revoke all on public.profiles,public.coach_trainees,public.notifications from anon, authenticated;
grant select on public.profiles,public.coach_trainees,public.notifications to authenticated;

create policy profile_read on public.profiles for select to authenticated using (
  (select or_private.has_live_session()) and (
    id=(select auth.uid()) or exists (
      select 1 from public.coach_trainees r where r.active and profiles.id in (r.coach_id,r.trainee_id)
    )
  )
);
create policy relationship_read on public.coach_trainees for select to authenticated using (or_private.can_access(id));
create policy notification_read on public.notifications for select to authenticated using (
  recipient_id=(select auth.uid()) and or_private.can_access(relationship_id)
);
