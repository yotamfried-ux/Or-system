-- What the "who to contact" list is worked out from. The rules and every threshold are in src/lib/contact-rules.ts.
-- Nothing about health or pain is read here.

-- Days the coach is closed. The holiday calendar is used when it is installed, the closed dates of the booking rules otherwise.
create function or_private.contact_closed_days(p_from date, p_to date) returns date[]
language plpgsql stable security definer set search_path = '' as $$
declare
  days date[];
begin
  if to_regprocedure('or_private.closed_days(date,date)') is not null then
    execute 'select array_agg(distinct d) from or_private.closed_days($1,$2) d' into days using p_from, p_to;
  else
    select array_agg(distinct x::date) into days
    from jsonb_array_elements_text(coalesce((or_private.effective_setting('booking', now())).settings -> 'exception_dates', '[]')) x
    where x::date between p_from and p_to;
  end if;
  return coalesce(days, '{}');
end $$;
revoke all on function or_private.contact_closed_days(date,date) from public, anon, authenticated;

create function or_private.contact_facts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := or_private.today();
  owner boolean := or_private.is_owner();
begin
  if not or_private.is_coach() then raise exception using errcode = '42501', message = 'coach_required'; end if;
  return (with mine as materialized (
    select r.id, r.coach_id, r.trainee_id, r.created_at, coalesce(o.full_name, p.display_name) as name
    from public.coach_trainees r join public.profiles p on p.id = r.trainee_id left join public.onboarding o on o.relationship_id = r.id
    where r.active and r.coach_id = auth.uid()
  ), spans as materialized (
    select s.* from or_private.report_spans() s join mine on mine.id = s.relationship_id where s.until > s.starts_on or s.status = 'active'
  ), cover as (
    select s.relationship_id, min(s.starts_on) as first_start,
      max(s.until) filter (where s.starts_on <= today) as until,
      max(s.starts_on) filter (where s.starts_on <= today and s.until > today) as current_start,
      bool_or(s.starts_on > today) as next,
      min(s.remaining_sessions) filter (where s.starts_on <= today and s.until > today and s.status = 'active') as sessions
    from spans s group by 1
  ), workouts as (
    select w.relationship_id, jsonb_agg(jsonb_build_array(w.day, w.done) order by w.at) as list
    from (select c.relationship_id, c.scheduled_at as at, timezone('Asia/Jerusalem', c.scheduled_at)::date as day, c.state in ('completed', 'partial') as done
      from public.calendar_workouts c join mine on mine.id = c.relationship_id
      where c.state <> 'cancelled' and (c.state in ('completed', 'partial') or c.scheduled_at < now())
        and c.scheduled_at >= timezone('Asia/Jerusalem', (today - 70)::timestamp)) w group by 1
  ), owed as (
    select d.relationship_id, min(d.since) as since from or_private.report_debts() d where owner group by 1
  ), later as (
    select x.relationship_id, jsonb_object_agg(x.rule, jsonb_build_object('until', x.until, 'set', x.set_at)) as rules
    from (select n.relationship_id, k.rule, max(k.until) as until, max(k.set_at) as set_at
      from public.notifications n join mine on mine.id = n.relationship_id and n.recipient_id = mine.coach_id
      cross join lateral (select case n.kind when 'contact_later' then split_part(n.dedupe_key, ':', 2)
          when 'chat_message' then 'message' when 'checkin_overdue' then 'checkin' when 'inactivity' then 'noWorkout' when 'membership_renewal_due' then 'ending' end as rule,
        -- What was put off on the home page is put off here too, and what was handled there stays handled for a week.
        case when n.snoozed_until > now() then timezone('Asia/Jerusalem', n.snoozed_until)::date
          when n.kind in ('checkin_overdue', 'inactivity', 'membership_renewal_due') and n.read_at > now() - interval '7 days'
            then timezone('Asia/Jerusalem', n.read_at)::date + 7 end as until,
        case when n.kind = 'contact_later' then n.read_at else n.created_at end as set_at) k
      where n.kind in ('contact_later', 'chat_message', 'checkin_overdue', 'inactivity', 'membership_renewal_due') and k.until > today
      group by 1, 2) x group by 1
  )
  select jsonb_build_object('today', today, 'closed', to_jsonb(or_private.contact_closed_days(today - 70, today)),
    'people', coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'joined', timezone('Asia/Jerusalem', m.created_at)::date,
      'firstStart', c.first_start, 'start', c.current_start, 'until', c.until, 'next', coalesce(c.next, false), 'sessions', c.sessions,
      'freezes', (select coalesce(jsonb_agg(jsonb_build_array(f.starts_on, f.ends_on) order by f.starts_on), '[]')
        from public.membership_freezes f join spans s on s.membership_id = f.membership_id where s.relationship_id = m.id and f.cancelled_at is null and f.ends_on > today - 70),
      'program', exists (select from public.program_assignments a where a.relationship_id = m.id and a.ended_at is null),
      'workouts', coalesce(w.list, '[]'),
      'lastDone', (select max(timezone('Asia/Jerusalem', x.scheduled_at)::date) from public.calendar_workouts x
        where x.relationship_id = m.id and x.state in ('completed', 'partial') and x.scheduled_at <= now()),
      'checkin', (select k.scheduled_date from (select q.scheduled_date, q.status from public.checkins q where q.relationship_id = m.id and q.scheduled_date <= today
        order by q.scheduled_date desc, q.id limit 1) k where k.status <> 'submitted'),
      'message', (select k.created_at from (select g.created_at, g.sender_id from public.chat_messages g where g.relationship_id = m.id
        order by g.created_at desc, g.id desc limit 1) k where k.sender_id = m.trainee_id),
      'owedSince', d.since, 'later', coalesce(l.rules, '{}')) order by m.name, m.id), '[]'))
  from mine m left join cover c on c.relationship_id = m.id left join workouts w on w.relationship_id = m.id
  left join owed d on d.relationship_id = m.id left join later l on l.relationship_id = m.id);
end $$;
revoke all on function or_private.contact_facts() from public, anon;
grant execute on function or_private.contact_facts() to authenticated;

-- Put the given reasons of one trainee off until a date, or bring them back with no date.
-- The same alerts on the home page wait with them.
create function or_private.contact_later(p_relationship uuid, p_rules text[], p_until date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := or_private.today();
  back timestamptz;
begin
  if not coalesce(or_private.is_relationship_coach(p_relationship), false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if coalesce(cardinality(p_rules), 0) not between 1 and 12 or exists (select from unnest(p_rules) x where x is null or x !~ '^[a-zA-Z]{1,30}$')
    or p_until <= today or p_until > today + 90 then
    raise exception using errcode = '22023', message = 'invalid_put_off';
  end if;
  back := timezone('Asia/Jerusalem', p_until::timestamp);
  insert into public.notifications(recipient_id, relationship_id, kind, dedupe_key, urgency, read_at, snoozed_until)
    select auth.uid(), p_relationship, 'contact_later', 'contact:' || x, 'normal', clock_timestamp(), back from (select distinct unnest(p_rules) x) r where p_until is not null
    on conflict (recipient_id, relationship_id, kind, dedupe_key) do update set read_at = excluded.read_at, snoozed_until = excluded.snoozed_until;
  if p_until is null then
    update public.notifications set snoozed_until = null where recipient_id = auth.uid() and relationship_id = p_relationship and kind = 'contact_later'
      and dedupe_key = any(select 'contact:' || x from unnest(p_rules) x);
  end if;
  update public.notifications n set snoozed_until = back
  where n.recipient_id = auth.uid() and n.relationship_id = p_relationship and n.read_at is null
    and n.kind = any(select k.kind from (values ('message', 'chat_message'), ('checkin', 'checkin_overdue'), ('noWorkout', 'inactivity'),
      ('ending', 'membership_renewal_due')) k(rule, kind) where k.rule = any(p_rules));
end $$;
revoke all on function or_private.contact_later(uuid,text[],date) from public, anon;
grant execute on function or_private.contact_later(uuid,text[],date) to authenticated;
