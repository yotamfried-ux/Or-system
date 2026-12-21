-- Only new individual bookings under a signed V2 policy acquire this
-- snapshot. A changed policy cannot reinterpret an older reservation.
create table or_private.personal_reservations (
  workout uuid primary key references public.calendar_workouts(id),
  membership uuid not null references public.memberships(id),
  policy uuid not null references public.membership_policies(id)
);
create table or_private.late_changes (
  workout uuid not null references or_private.personal_reservations(workout),
  revision bigint not null,
  scheduled_at timestamptz not null,
  moved_to timestamptz,
  receipt uuid unique not null default gen_random_uuid(),
  recorded_at timestamptz not null default now(),
  primary key(workout,revision)
);
alter table or_private.personal_reservations enable row level security;
alter table or_private.late_changes enable row level security;
revoke all on or_private.personal_reservations,or_private.late_changes from public,anon,authenticated,service_role;

create function or_private.snapshot_reservation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.state='planned' then
    insert into or_private.personal_reservations(workout,membership,policy)
      select new.id,m.id,m.policy_id from public.memberships m
      where m.relationship_id=new.relationship_id and m.status='active' and m.tier='personal'
        and m.starts_on<=timezone('Asia/Jerusalem',new.scheduled_at)::date
        and m.ends_on>timezone('Asia/Jerusalem',new.scheduled_at)::date
        and or_private.signed_v2(m);
  end if;
  return new;
end;
$$;
revoke all on function or_private.snapshot_reservation() from public,anon,authenticated,service_role;
create trigger booking_terms_snapshot after insert on public.calendar_workouts
for each row execute function or_private.snapshot_reservation();

-- No path may confirm a late change without recording the corresponding
-- debit. A direct legacy RPC can only request a fresh confirmation.
create function or_private.guard_personal_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.state='planned' and (new.state='cancelled' or new.scheduled_at<>old.scheduled_at)
    and old.scheduled_at<=now()+interval '48 hours'
    and exists(select from or_private.personal_reservations where workout=old.id)
    and or_private.is_relationship_trainee(old.relationship_id)
    and not exists(select from or_private.late_changes c where c.workout=old.id and c.revision=old.revision
      and c.scheduled_at=old.scheduled_at
      and c.moved_to is not distinct from case when new.state<>'cancelled' then new.scheduled_at end)
  then raise exception using errcode='PT409',message='late_credit_confirmation_required'; end if;
  return new;
end;
$$;
revoke all on function or_private.guard_personal_change() from public,anon,authenticated,service_role;
create trigger personal_booking_consent before update on public.calendar_workouts
for each row execute function or_private.guard_personal_change();

-- An explicit trainee decision covers one schedule revision and the one
-- selected replacement time (NULL means cancel). Roll back the whole debit
-- if conflicts, business closures or any other booking guard reject it.
create function or_private.trainee_change_booking(workout uuid,expected bigint,replacement timestamptz,accept_credit boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  w public.calendar_workouts;
  snapshot or_private.personal_reservations;
  receipt_id uuid;
  membership public.memberships;
begin
  select * into w from public.calendar_workouts c where c.id=workout
    and or_private.is_relationship_trainee(c.relationship_id) for update;
  if not found or exists(select from public.group_session_participants where calendar_workout_id=w.id and removed_at is null)
    then raise exception using errcode='PT404',message='calendar_workout_not_found'; end if;
  if w.revision=expected+1 and ((w.state='cancelled' and replacement is null)
    or (w.state='planned' and w.scheduled_at=replacement)) then return; end if;
  if w.revision is distinct from expected or w.state<>'planned' then
    raise exception using errcode='PT409',message='calendar_revision_conflict';
  end if;
  if replacement=w.scheduled_at then return; end if;
  select * into snapshot from or_private.personal_reservations b where b.workout=w.id;
  if found and w.scheduled_at<=now()+interval '48 hours' then
    if accept_credit is not true then
      raise exception using errcode='PT409',message='late_credit_confirmation_required';
    end if;
    perform 1 from public.coach_trainees where id=w.relationship_id and active for share;
    if not found then raise insufficient_privilege; end if;
    select * into membership from public.memberships m where m.id=snapshot.membership
      and m.relationship_id=w.relationship_id and m.status='active' and m.remaining_sessions>0 for update;
    if not found then raise exception using errcode='PT409',message='session_balance_unavailable'; end if;
    insert into or_private.late_changes(workout,revision,scheduled_at,moved_to)
      values(w.id,w.revision,w.scheduled_at,replacement) returning receipt into receipt_id;
    update public.memberships set remaining_sessions=remaining_sessions-1,revision=revision+1 where id=membership.id;
    insert into public.membership_events(membership_id,relationship_id,request_id,kind,data)
    values(membership.id,w.relationship_id,receipt_id,'session_used',jsonb_build_object(
      'covered',true,'reason','late_change','workout',w.id,'revision',w.revision,'policy',snapshot.policy));
  end if;
  if replacement is null then
    perform or_private.trainee_cancel_workout(w.id,w.revision);
  else
    perform or_private.move_workout_v1(w.id,w.revision,replacement);
  end if;
end;
$$;
revoke all on function or_private.trainee_change_booking(uuid,bigint,timestamptz,boolean) from public,anon;
grant execute on function or_private.trainee_change_booking(uuid,bigint,timestamptz,boolean) to authenticated;

-- Preserve the original booking validation.
create or replace function or_private.move_workout_v1(p_id uuid, p_expected_revision bigint, p_scheduled_at timestamptz)
returns public.calendar_workouts language plpgsql security definer set search_path = '' as $$
declare
  v_calendar public.calendar_workouts;
begin
  select * into v_calendar from public.calendar_workouts
  where id = p_id and or_private.can_access(relationship_id) for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'calendar_workout_not_found';
  end if;
  if v_calendar.state <> 'planned' then
    raise exception using errcode = 'PT409', message = 'calendar_workout_not_planned';
  end if;
  if v_calendar.revision > 0 and p_expected_revision = v_calendar.revision - 1
      and p_scheduled_at = v_calendar.scheduled_at then
    return v_calendar;
  end if;
  if v_calendar.revision is distinct from p_expected_revision then
    raise exception using errcode = 'PT409', message = 'calendar_revision_conflict';
  end if;
  if p_scheduled_at is null or not isfinite(p_scheduled_at) or p_scheduled_at < now() then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  if p_scheduled_at = v_calendar.scheduled_at then
    return v_calendar;
  end if;
  perform or_private.consume_rate('workout_move', 60);
  if not exists(select from or_private.personal_reservations where workout=v_calendar.id) then
    perform or_private.require_reschedule_notice(v_calendar.relationship_id, v_calendar.scheduled_at);
  end if;
  update public.calendar_workouts set scheduled_at = p_scheduled_at, revision = revision + 1
  where id = p_id returning * into v_calendar;
  perform or_private.audit('workout_rescheduled', v_calendar.relationship_id, p_id);
  return v_calendar;
end;
$$;

create or replace function or_private.enforce_booking_policy()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  policy public.business_setting_versions;
  mode_rules jsonb;
  is_trainee boolean;
  local_day text;
  in_group boolean;
begin
  if tg_op = 'UPDATE' then
    new.booking_policy_version_id := old.booking_policy_version_id;
  end if;
  if tg_op = 'INSERT' or new.scheduled_at is distinct from old.scheduled_at then
    perform 1 from public.coach_trainees where id = new.relationship_id for share;
  end if;
  is_trainee := exists (select 1 from public.coach_trainees r where r.id = new.relationship_id and r.trainee_id = auth.uid());
  in_group := tg_op = 'UPDATE' and exists (select 1 from public.group_session_participants p
    where p.calendar_workout_id = new.id and p.removed_at is null);

  if tg_op = 'INSERT' then
    new.booking_policy_version_id := (or_private.effective_setting('booking', now())).id;
    if or_private.restriction_applies(new.relationship_id, 'schedule', now()) then
      raise exception using errcode = 'PT409', message = 'booking_restricted';
    end if;
  elsif new.scheduled_at is distinct from old.scheduled_at and not in_group then
    if or_private.restriction_applies(new.relationship_id, 'move', now()) then
      raise exception using errcode = 'PT409', message = 'booking_restricted';
    end if;
  end if;

  -- New reservations use the policy in force; changes use the reservation's own snapshot (B03).
  if tg_op = 'INSERT' then
    select * into policy from public.business_setting_versions where id = new.booking_policy_version_id;
  else
    select * into policy from public.business_setting_versions where id = old.booking_policy_version_id;
  end if;
  -- Closures are explicit business exceptions: both the reservation's snapshot and
  -- the policy in force are honoured for any new time.
  local_day := timezone('Asia/Jerusalem', new.scheduled_at)::date::text;
  if (tg_op = 'INSERT' or new.scheduled_at is distinct from old.scheduled_at) and (
      coalesce(policy.settings->'exception_dates','[]'::jsonb) ? local_day
      or coalesce((or_private.effective_setting('booking', now())).settings->'exception_dates','[]'::jsonb) ? local_day) then
    raise exception using errcode = 'PT409', message = 'booking_date_unavailable';
  end if;
  if policy.id is null then return new; end if;

  mode_rules := policy.settings->'modes'->or_private.booking_mode(new.relationship_id, coalesce(old.scheduled_at, new.scheduled_at));
  if not is_trainee then return new; end if;
  if tg_op='UPDATE' and exists(select from or_private.personal_reservations where workout=old.id) then
    -- V2 governs the credit decision. Keep all other snapshot constraints.
    mode_rules:=(policy.settings->'modes'->'personal')-'reschedule_notice_minutes'-'cancel_notice_minutes';
  end if;
  if mode_rules is null then return new; end if;

  if tg_op = 'UPDATE' and new.scheduled_at is distinct from old.scheduled_at then
    if mode_rules ? 'reschedule_notice_minutes'
      and old.scheduled_at < now() + make_interval(mins => (mode_rules->>'reschedule_notice_minutes')::integer) then
      raise exception using errcode = 'PT409', message = 'reschedule_window_closed';
    end if;
    if mode_rules ? 'min_lead_minutes'
      and new.scheduled_at < now() + make_interval(mins => (mode_rules->>'min_lead_minutes')::integer) then
      raise exception using errcode = 'PT409', message = 'booking_lead_time';
    end if;
    if mode_rules ? 'horizon_days'
      and timezone('Asia/Jerusalem', new.scheduled_at)::date > or_private.today() + (mode_rules->>'horizon_days')::integer then
      raise exception using errcode = 'PT409', message = 'booking_horizon';
    end if;
  elsif tg_op = 'UPDATE' and new.state = 'cancelled' and old.state = 'planned' then
    if mode_rules ? 'cancel_notice_minutes'
      and old.scheduled_at < now() + make_interval(mins => (mode_rules->>'cancel_notice_minutes')::integer) then
      raise exception using errcode = 'PT409', message = 'cancel_window_closed';
    end if;
  end if;
  return new;
end;
$$;
