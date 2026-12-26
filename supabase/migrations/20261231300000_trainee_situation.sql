-- The present situation of a trainee, one rule for the client list, the card and the home page.
-- The rule and its order are in src/lib/contact-rules.ts. Here are only the facts, for everybody or for the given relationships.

create function or_private.contact_facts(p_only uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := or_private.today();
  owner boolean := or_private.is_owner();
begin
  if not or_private.is_coach() then raise exception using errcode = '42501', message = 'coach_required'; end if;
  return (with mine as materialized (
    select r.id, r.coach_id, r.trainee_id, r.created_at, coalesce(o.full_name, p.display_name) as name
    from public.coach_trainees r join public.profiles p on p.id = r.trainee_id left join public.onboarding o on o.relationship_id = r.id
    where r.active and r.coach_id = auth.uid() and (p_only is null or r.id = any(p_only))
  ), spans as materialized (
    -- One call for everybody, or one for each of the few that were asked for.
    select s.* from (select x.* from or_private.report_spans() x where p_only is null
      union all select x.* from mine cross join lateral or_private.report_spans(mine.id) x where p_only is not null) s
    join mine on mine.id = s.relationship_id where s.until > s.starts_on or s.status = 'active'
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
        -- Without a program nobody has said yet whether it took place, so it is neither done nor missed.
        and (c.assignment_id is not null or c.state = 'completed' or c.missed_at is not null)
        and c.scheduled_at >= timezone('Asia/Jerusalem', (today - 70)::timestamp)) w group by 1
  ), owed as (
    select d.relationship_id, min(d.since) as since from or_private.report_debts() d where owner and p_only is null group by 1
    union all
    select l.relationship_id, min(l.due_on) from mine cross join lateral or_private.charge_ledger(today, mine.id) l
    where owner and p_only is not null and l.unknown_reason is null and not l.asked and l.remaining_minor > 0 and l.due_on <= today group by 1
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
      'program', exists (select from public.program_assignments a where a.relationship_id = m.id and a.ended_at is null)
        -- Whoever trains with Or without a program is not waiting for one.
        or exists (select from public.calendar_workouts x where x.relationship_id = m.id and x.assignment_id is null
          and x.state <> 'cancelled' and x.scheduled_at > now() - interval '14 days'),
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
revoke all on function or_private.contact_facts(uuid[]) from public, anon;
grant execute on function or_private.contact_facts(uuid[]) to authenticated;

create or replace function or_private.contact_facts() returns jsonb
language sql stable security definer set search_path = '' as $$ select or_private.contact_facts(null) $$;

-- What the contact list does not need: how far the joining is, what is booked next, and which alerts are open.
-- Kept apart from contact_facts, which says nothing about health. Of a declaration only what the coach may see already.
create function or_private.situation_facts(p_only uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := or_private.today();
begin
  if not or_private.is_coach() then raise exception using errcode = '42501', message = 'coach_required'; end if;
  return (select coalesce(jsonb_object_agg(r.id, jsonb_build_object(
      'form', exists (select from public.onboarding o where o.relationship_id = r.id and o.completed_at is not null),
      'tier', m.tier,
      'begins', case when m.starts_on > today then m.starts_on end,
      'booked', (select jsonb_build_object('at', c.scheduled_at, 'alone', c.kind = 'self') from public.calendar_workouts c
        where c.relationship_id = r.id and c.scheduled_at > now() and c.state in ('planned', 'in_progress') order by c.scheduled_at, c.id limit 1),
      'unsigned', m.id is not null and exists (select from jsonb_each_text(or_private.missing_documents(r.id)) d where d.value = 'true'),
      'certificate', coalesce((select h.clearance_required and h.expires_on > today
          and exists (select from or_private.shared_declarations s where s.declaration_id = h.id)
          and not exists (select from or_private.certificates f where f.declaration_id = h.id)
        from or_private.latest_declaration(r.id) h), false),
      'alerts', (select coalesce(jsonb_agg(jsonb_build_array(
          -- A moved workout that waits for an answer is a request, and not only news.
          case when n.kind = 'booking_moved' and exists (select from public.calendar_workouts w where w.relationship_id = r.id
            and w.id::text = split_part(n.dedupe_key, ':', 2) and w.move_state = 'waiting' and w.state = 'planned' and w.scheduled_at > now())
          then 'move_waiting' else n.kind end, n.dedupe_key) order by n.created_at desc, n.id), '[]') from public.notifications n
        where n.relationship_id = r.id and n.recipient_id = r.coach_id and n.read_at is null and (n.snoozed_until is null or n.snoozed_until <= now())
          and n.kind in ('pain_reported', 'checkin_pain', 'checkin_low_score', 'health_declared', 'certificate_attached', 'chat_message',
            'booking_moved', 'booking_cancelled', 'checkin_overdue', 'inactivity')))), '{}')
    from public.coach_trainees r left join public.memberships m on m.relationship_id = r.id and m.status = 'active' and m.ends_on > today
    where r.active and r.coach_id = auth.uid() and (p_only is null or r.id = any(p_only)));
end $$;
revoke all on function or_private.situation_facts(uuid[]) from public, anon;
grant execute on function or_private.situation_facts(uuid[]) to authenticated;

-- The list. `attention` in the filters is {"coach": id, "ids": [...]}: whom the rule above found waiting for this coach.
-- Without it the open reports are counted, as before.
-- A membership that starts later is still joining, and one that has not started or is over is not ending.
do $do$
declare
  edits text[] := array[
    ['roster_candidates(jsonb,uuid,uuid[],date)',
      $$when b.membership_id is null then$$,
      $$when b.membership_id is null or (b.membership_status = 'active' and b.starts_on > today) then$$],
    ['roster_candidates(jsonb,uuid,uuid[],date)',
      $$c.active and exists(select from public.notifications n where n.relationship_id=c.relationship_id
      and n.recipient_id=c.coach_id and n.read_at is null and n.kind in ('pain_reported','checkin_pain','checkin_low_score')),$$,
      $$c.active and (coalesce(p_filters #> '{attention,ids}' ? c.relationship_id::text, false)
      or p_filters #>> '{attention,coach}' is distinct from c.coach_id::text and exists(select from public.notifications n where n.relationship_id=c.relationship_id
      and n.recipient_id=c.coach_id and n.read_at is null and n.kind in ('pain_reported','checkin_pain','checkin_low_score'))),$$],
    ['roster_candidates(jsonb,uuid,uuid[],date)',
      $$c.membership_status='active' and (c.ends_on<=today+14$$,
      $$c.membership_status='active' and c.starts_on<=today and c.ends_on>today and (c.ends_on<=today+14$$],
    ['roster_by_name(uuid,text,integer,integer,boolean)',
      $$coalesce(r.active and (m.ends_on<=$$,
      $$coalesce(r.active and m.starts_on<=(select or_private.today()) and m.ends_on>(select or_private.today()) and (m.ends_on<=$$],
    -- The file holds the rows of the screen, so it takes the same filter.
    ['validate_workbook(text,jsonb,text[])', $$'sort','part']$$, $$'sort','part','attention']$$],
    -- A payment says for which membership it was: from when, until when.
    ['business_workbook(jsonb,text[])', $$'refunded_minor','linked']
      order by m.on_date, m.name, m.id), '[]') from or_private.report_money(a, b) m)$$,
      $$'refunded_minor','linked'] || jsonb_build_object('starts_on', s.starts_on, 'until', s.until)
      order by m.on_date, m.name, m.id), '[]') from or_private.report_money(a, b) m left join public.payment_records p on p.id = m.payment_id
      left join or_private.report_spans() s on s.membership_id = p.membership_id)$$]];
  edit text[];
  body text;
begin
  foreach edit slice 1 in array edits loop
    body := pg_get_functiondef(('or_private.' || edit[1])::regprocedure);
    if length(body) - length(replace(body, edit[2], '')) <> length(edit[2]) then raise exception '% changed: %', edit[1], edit[2]; end if;
    execute replace(body, edit[2], edit[3]);
  end loop;
end $do$;
