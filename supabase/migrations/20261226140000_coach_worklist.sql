-- The coach's work list: something marked as handled can be put back, and something that can wait returns the next morning.
alter table public.notifications add column snoozed_until timestamptz;

create function or_private.require_own_alerts(p_ids uuid[]) returns void
language plpgsql set search_path = '' as $$
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 50 or array_position(p_ids, null) is not null then
    raise exception using errcode = '22023', message = 'invalid_notifications';
  end if;
  -- All of them belong to the coach who asks, or nothing changes.
  if (select count(*) from public.notifications n join public.coach_trainees r on r.id = n.relationship_id
      where n.id = any(p_ids) and n.recipient_id = auth.uid() and r.coach_id = auth.uid() and or_private.can_access(r.id))
    <> (select count(distinct x) from unnest(p_ids) x) then
    raise exception using errcode = '42501', message = 'notification_unavailable';
  end if;
end;
$$;
revoke all on function or_private.require_own_alerts(uuid[]) from public, anon, authenticated, service_role;

create function or_private.reopen_notifications(p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform or_private.require_own_alerts(p_ids);
  update public.notifications set read_at = null, snoozed_until = null where id = any(p_ids);
end;
$$;

-- Until the quiet hours end tomorrow. A pain report never waits.
create function or_private.snooze_notifications(p_ids uuid[]) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_until timestamptz;
begin
  perform or_private.require_own_alerts(p_ids);
  if exists (select from public.notifications where id = any(p_ids) and kind in ('pain_reported', 'checkin_pain')) then
    raise exception using errcode = '22023', message = 'pain_cannot_wait';
  end if;
  v_until := timezone('Asia/Jerusalem', or_private.today() + 1 + coalesce(
    ((or_private.effective_setting('notifications', now())).settings -> 'quiet_hours' ->> 'end')::time, '08:00'));
  update public.notifications set snoozed_until = v_until where id = any(p_ids) and read_at is null;
  return v_until;
end;
$$;
revoke all on function or_private.reopen_notifications(uuid[]), or_private.snooze_notifications(uuid[]) from public, anon, service_role;
grant execute on function or_private.reopen_notifications(uuid[]), or_private.snooze_notifications(uuid[]) to authenticated;
