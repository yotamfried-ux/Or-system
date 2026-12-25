-- One definition behind every number of the business overview, the rows it opens to, and the Excel file.
-- Money: recorded payments and refunds that were not cancelled, by the day the money moved.
-- Debts: the charges that fell due, as of today. Workouts: those whose time has passed; a partial one was done.

-- The days on which a membership really applied: a replaced one ends on the day it was replaced,
-- and nothing applies after the coaching was closed.
create function or_private.report_spans(p_only uuid default null)
returns table(relationship_id uuid, membership_id uuid, name text, plan text, tier text, starts_on date, until date, remaining_sessions integer, status text)
language sql stable security definer set search_path = '' as $$
  select m.relationship_id, m.id, coalesce(o.full_name, p.display_name), coalesce(v.title, pl.title), m.tier, m.starts_on,
    least(m.ends_on, case when m.status = 'changed' then (select min(timezone('Asia/Jerusalem', e.occurred_at)::date)
        from public.membership_events e where e.membership_id = m.id and e.kind = 'changed') end,
      timezone('Asia/Jerusalem', r.closed_at)::date),
    m.remaining_sessions, m.status
  from public.memberships m
  join public.coach_trainees r on r.id = m.relationship_id
  join public.profiles p on p.id = r.trainee_id
  left join public.onboarding o on o.relationship_id = r.id
  left join public.plan_versions v on v.id = m.plan_version_id
  left join public.plans pl on pl.id = v.plan_id
  where p_only is null or m.relationship_id = p_only
$$;
revoke all on function or_private.report_spans(uuid) from public, anon, authenticated;

create function or_private.report_money(p_from date, p_to date)
returns table(id uuid, kind text, on_date date, relationship_id uuid, name text, plan text, amount_minor bigint, currency text, method text,
  reference text, note text, payment_id uuid, refunded_minor bigint, linked boolean)
language sql stable security definer set search_path = '' as $$
  with entries as (
    select p.id, 'payment' as kind, p.received_on as on_date, p.amount_minor, p.id as payment_id, null::text as reason
    from public.payment_records p where p.received_on between p_from and p_to and p.reversed_at is null
    union all
    select f.id, 'refund', f.refunded_on, -f.amount_minor, f.payment_id, f.reason
    from public.payment_refunds f join public.payment_records p on p.id = f.payment_id
    where f.refunded_on between p_from and p_to and f.reversed_at is null and p.reversed_at is null
  )
  select e.id, e.kind, e.on_date, p.relationship_id, coalesce(o.full_name, pr.display_name), coalesce(v.title, pl.title), e.amount_minor::bigint,
    p.currency, p.method, p.external_reference, coalesce(e.reason, p.note), e.payment_id,
    (select coalesce(sum(f.amount_minor), 0) from public.payment_refunds f where f.payment_id = p.id and f.reversed_at is null)::bigint,
    p.membership_id is not null
  from entries e
  join public.payment_records p on p.id = e.payment_id
  join public.coach_trainees r on r.id = p.relationship_id
  join public.profiles pr on pr.id = r.trainee_id
  left join public.onboarding o on o.relationship_id = r.id
  left join public.memberships m on m.id = p.membership_id
  left join public.plan_versions v on v.id = m.plan_version_id
  left join public.plans pl on pl.id = v.plan_id
$$;
revoke all on function or_private.report_money(date,date) from public, anon, authenticated;

create function or_private.report_people(p_kind text, p_from date, p_to date)
returns table(relationship_id uuid, name text, plan text, tier text, starts_on date, until date, remaining_sessions integer)
language sql stable security definer set search_path = '' as $$
  with spans as materialized (select s.* from or_private.report_spans() s where s.until > s.starts_on or s.status = 'active'),
  picked as (
    select s.*, row_number() over (partition by s.relationship_id order by s.until desc, s.starts_on desc, s.membership_id) as n
    from spans s where case p_kind
      -- whoever a membership covered on the last day, a frozen one included
      when 'active' then s.starts_on <= p_to and s.until > p_to
      -- the first membership ever started in the period
      when 'joined' then s.starts_on between p_from and p_to
        and not exists (select from spans e where e.relationship_id = s.relationship_id and e.starts_on < s.starts_on)
      -- the membership ended in the period and no other one goes on after it
      when 'left' then s.until between p_from and p_to
        and not exists (select from spans e where e.relationship_id = s.relationship_id and (e.until > s.until or e.starts_on >= s.until))
      -- the last membership ends within the days given, counted from tomorrow
      when 'ending' then s.starts_on <= p_from and s.until > p_from and s.until <= p_to
        and not exists (select from spans e where e.relationship_id = s.relationship_id and e.until > s.until)
      end
  )
  select p.relationship_id, p.name, p.plan, p.tier, p.starts_on, p.until, p.remaining_sessions from picked p where p.n = 1
$$;
revoke all on function or_private.report_people(text,date,date) from public, anon, authenticated;

create function or_private.report_workouts(p_from date, p_to date)
returns table(id uuid, relationship_id uuid, name text, on_date date, workout text, state text, done boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.relationship_id, coalesce(o.full_name, p.display_name), timezone('Asia/Jerusalem', c.scheduled_at)::date,
    coalesce((select w ->> 'name' from public.program_versions v, jsonb_array_elements(v.workouts) w
      where v.program_id = a.program_id and v.version = a.program_version and w ->> 'key' = c.workout_key limit 1), 'אימון ' || c.workout_key),
    c.state, c.state in ('completed', 'partial')
  from public.calendar_workouts c
  join public.coach_trainees r on r.id = c.relationship_id
  join public.profiles p on p.id = r.trainee_id
  left join public.onboarding o on o.relationship_id = r.id
  left join public.program_assignments a on a.id = c.assignment_id
  where c.scheduled_at >= timezone('Asia/Jerusalem', p_from::timestamp) and c.scheduled_at < timezone('Asia/Jerusalem', (p_to + 1)::timestamp)
    and c.state <> 'cancelled' and (c.state in ('completed', 'partial') or c.scheduled_at < now())
$$;
revoke all on function or_private.report_workouts(date,date) from public, anon, authenticated;

create function or_private.report_debts()
returns table(relationship_id uuid, name text, currency text, owed_minor bigint, since date, charges integer)
language sql stable security definer set search_path = '' as $$
  select l.relationship_id, coalesce(o.full_name, p.display_name), l.currency, sum(l.remaining_minor)::bigint, min(l.due_on), count(*)::integer
  from or_private.charge_ledger(or_private.today(), null) l
  join public.coach_trainees r on r.id = l.relationship_id
  join public.profiles p on p.id = r.trainee_id
  left join public.onboarding o on o.relationship_id = r.id
  where l.unknown_reason is null and l.remaining_minor > 0 and l.due_on <= or_private.today()
  group by 1, 2, 3
$$;
revoke all on function or_private.report_debts() from public, anon, authenticated;

create function or_private.report_sum(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.currency, jsonb_build_object('net', x.net, 'back', x.back, 'count', x.n)), '{}')
  from (select m.currency, sum(m.amount_minor) as net, coalesce(-sum(m.amount_minor) filter (where m.kind = 'refund'), 0) as back, count(*) as n
    from or_private.report_money(p_from, p_to) m group by m.currency) x
$$;
revoke all on function or_private.report_sum(date,date) from public, anon, authenticated;

create function or_private.report_overview(p_from date, p_to date, p_before_from date, p_before_to date, p_months_from date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := or_private.today();
begin
  perform or_private.require_owner(false);
  perform or_private.validate_period(p_from, p_to);
  perform or_private.validate_period(p_before_from, p_before_to);
  perform or_private.validate_period(p_months_from, today);
  return (with lists(kind, a, b) as (values ('active', p_from, p_to), ('joined', p_from, p_to), ('left', p_from, p_to), ('ending', today, today + 14)),
  people as (
    select l.kind, count(x.relationship_id) as n, coalesce(jsonb_agg(x.name order by x.until, x.name) filter (where x.pos <= 2), '[]') as names
    from lists l left join lateral (select p.*, row_number() over (order by p.until, p.name) as pos
      from or_private.report_people(l.kind, l.a, l.b) p) x on true group by l.kind
  ), attendance as materialized (
    select w.relationship_id, w.name, count(*) as total, count(*) filter (where w.done) as done
    from or_private.report_workouts(p_from, p_to) w group by 1, 2
  )
  select jsonb_build_object('today', today,
    'income', or_private.report_sum(p_from, p_to), 'income_before', or_private.report_sum(p_before_from, p_before_to),
    'first_payment', (select min(received_on) from public.payment_records where reversed_at is null),
    'first_membership', (select min(starts_on) from public.memberships),
    'months', (select jsonb_agg(jsonb_build_object('month', to_char(d, 'YYYY-MM'),
        'sum', or_private.report_sum(d::date, least(today, (d + interval '1 month')::date - 1))) order by d)
      from generate_series(date_trunc('month', p_months_from::timestamp), date_trunc('month', today::timestamp), interval '1 month') d),
    'debt', jsonb_build_object('sum', (select coalesce(jsonb_object_agg(currency, owed), '{}')
        from (select currency, sum(owed_minor) owed from or_private.report_debts() group by 1) x),
      'people', (select count(distinct relationship_id) from or_private.report_debts()),
      'unknown', (select count(distinct relationship_id) from or_private.charge_ledger(today, null) where unknown_reason is not null and due_on <= today)),
    'people', (select jsonb_object_agg(kind, jsonb_build_object('count', n, 'names', names)) from people),
    'active_before', (select count(*) from or_private.report_people('active', p_before_from, p_before_to)),
    'workouts', (select jsonb_build_object('total', coalesce(sum(total), 0), 'done', coalesce(sum(done), 0)) from attendance),
    'workouts_before', (select jsonb_build_object('total', count(*), 'done', count(*) filter (where done))
      from or_private.report_workouts(p_before_from, p_before_to)),
    'attendance', (select coalesce(jsonb_agg(to_jsonb(x) order by x.done::numeric / x.total, x.total desc, x.name), '[]')
      from (select * from attendance a order by a.done::numeric / a.total, a.total desc, a.name limit 4) x)));
end $$;
revoke all on function or_private.report_overview(date,date,date,date,date) from public, anon;
grant execute on function or_private.report_overview(date,date,date,date,date) to authenticated;

-- The rows behind one figure, fifty at a time, with the same totals the overview shows.
create function or_private.report_list(p_kind text, p_from date, p_to date, p_page integer default 1) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := or_private.today();
  skip integer;
  result jsonb;
begin
  perform or_private.require_owner(false);
  perform or_private.validate_period(p_from, p_to);
  if p_page is null or p_page not between 1 and 100000 then raise exception using errcode = '22023', message = 'invalid_page'; end if;
  skip := (p_page - 1) * 50;
  if p_kind = 'income' then
    select jsonb_build_object('total', count(*), 'sum', or_private.report_sum(p_from, p_to),
      'rows', coalesce(jsonb_agg(to_jsonb(x) - 'pos' order by x.pos) filter (where x.pos > skip and x.pos <= skip + 50), '[]')) into result
    from (select m.*, row_number() over (order by m.on_date desc, m.name, m.id) as pos from or_private.report_money(p_from, p_to) m) x;
    return result || jsonb_build_object('plans', (select coalesce(jsonb_agg(to_jsonb(g) order by g.net desc, g.plan), '[]')
      from (select plan, currency, linked, sum(amount_minor) as net from or_private.report_money(p_from, p_to) group by 1, 2, 3) g));
  elsif p_kind = 'debt' then
    select jsonb_build_object('total', count(*),
      'rows', coalesce(jsonb_agg(to_jsonb(x) - 'pos' order by x.pos) filter (where x.pos > skip and x.pos <= skip + 50), '[]')) into result
    from (select d.*, row_number() over (order by d.owed_minor desc, d.name, d.relationship_id) as pos from or_private.report_debts() d) x;
    return result;
  elsif p_kind in ('active', 'joined', 'left', 'ending') then
    select jsonb_build_object('total', count(*),
      'rows', coalesce(jsonb_agg(to_jsonb(x) - 'pos' order by x.pos) filter (where x.pos > skip and x.pos <= skip + 50), '[]')) into result
    from (select p.*, row_number() over (order by case when p_kind in ('left', 'ending') then p.until end, p.name, p.relationship_id) as pos
      from or_private.report_people(p_kind, case when p_kind = 'ending' then today else p_from end,
        case when p_kind = 'ending' then today + 14 else p_to end) p) x;
    return result;
  elsif p_kind = 'attendance' then
    select jsonb_build_object('total', count(*),
      'rows', coalesce(jsonb_agg(to_jsonb(x) - 'pos' order by x.pos) filter (where x.pos > skip and x.pos <= skip + 50), '[]')) into result
    from (select g.*, row_number() over (order by g.done::numeric / g.total, g.total desc, g.name, g.relationship_id) as pos
      from (select w.relationship_id, w.name, count(*) as total, count(*) filter (where w.done) as done, count(*) filter (where w.state = 'partial') as partial
        from or_private.report_workouts(p_from, p_to) w group by 1, 2) g) x;
    return result;
  end if;
  raise exception using errcode = '22023', message = 'invalid_filter';
end $$;
revoke all on function or_private.report_list(text,date,date,integer) from public, anon;
grant execute on function or_private.report_list(text,date,date,integer) to authenticated;

-- One Excel file: trainees, payments, workouts. No contact details, no health information, no free-text notes.
create function or_private.business_workbook(p_filters jsonb, p_columns text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  a date := (p_filters ->> 'from')::date;
  b date := (p_filters ->> 'to')::date;
  sheets jsonb := '{}';
  lines integer;
begin
  perform or_private.validate_period(a, b);
  if 'clients' = any(p_columns) then
    sheets := sheets || jsonb_build_object('clients', (with spans as (
      select s.*, row_number() over (partition by s.relationship_id order by s.until desc, s.starts_on desc, s.membership_id) as n
      from or_private.report_spans() s where s.starts_on <= b and s.until >= a and (s.until > s.starts_on or s.status = 'active')
    ), did as (
      select w.relationship_id, w.name, count(*) as total, count(*) filter (where w.done) as done from or_private.report_workouts(a, b) w group by 1, 2
    ), owed as (
      select d.relationship_id, d.name, jsonb_agg(jsonb_build_object('minor', d.owed_minor, 'currency', d.currency) order by d.currency) as money
      from or_private.report_debts() d group by 1, 2
    ), everyone as (
      select relationship_id, name from spans where n = 1 union select relationship_id, name from did union select relationship_id, name from owed
    )
    select coalesce(jsonb_agg(jsonb_build_object('name', e.name, 'plan', s.plan, 'tier', s.tier, 'starts_on', s.starts_on, 'until', s.until,
      'active', coalesce(s.starts_on <= b and s.until > b, false),
      'remaining_sessions', case when s.status = 'active' then s.remaining_sessions end, 'total', coalesce(d.total, 0), 'done', coalesce(d.done, 0), 'owed', o.money)
      order by e.name, e.relationship_id), '[]')
    from everyone e left join spans s on s.relationship_id = e.relationship_id and s.n = 1
    left join did d on d.relationship_id = e.relationship_id left join owed o on o.relationship_id = e.relationship_id));
  end if;
  if 'payments' = any(p_columns) then
    sheets := sheets || jsonb_build_object('payments', (select coalesce(jsonb_agg(to_jsonb(m) - array['id','relationship_id','payment_id','note','refunded_minor','linked']
      order by m.on_date, m.name, m.id), '[]') from or_private.report_money(a, b) m));
  end if;
  if 'workouts' = any(p_columns) then
    sheets := sheets || jsonb_build_object('workouts', (select coalesce(jsonb_agg(jsonb_build_object('on_date', w.on_date, 'name', w.name, 'workout', w.workout,
      'state', w.state) order by w.on_date, w.name, w.id), '[]') from or_private.report_workouts(a, b) w));
  end if;
  select coalesce(sum(jsonb_array_length(value)), 0) into lines from jsonb_each(sheets);
  return jsonb_build_object('kind', 'business', 'filters', p_filters, 'columns', p_columns, 'report', sheets, 'total', lines, 'rowCount', lines, 'parts', 1);
end $$;
revoke all on function or_private.business_workbook(jsonb,text[]) from public, anon, authenticated;

alter table or_private.export_jobs drop constraint export_jobs_kind_check,
  add constraint export_jobs_kind_check check (kind in ('customers', 'financial', 'subject_access', 'business'));

do $$
declare
  body text;
  was text;
begin
  body := pg_get_functiondef('or_private.export_columns(text)'::regprocedure);
  was := 'when ''financial'' then';
  if length(body) - length(replace(body, was, '')) <> length(was) then raise exception 'export_columns changed'; end if;
  execute replace(body, was, 'when ''business'' then array[''clients'',''payments'',''workouts'']
    ' || was);

  body := pg_get_functiondef('or_private.validate_workbook(text,jsonb,text[])'::regprocedure);
  was := 'if p_kind not in (''customers'',''financial'')';
  if length(body) - length(replace(body, was, '')) <> length(was) then raise exception 'validate_workbook changed'; end if;
  body := replace(body, was, 'if p_kind not in (''customers'',''financial'',''business'')');
  was := 'if p_kind = ''customers'' and exists';
  if length(body) - length(replace(body, was, '')) <> length(was) then raise exception 'validate_workbook changed'; end if;
  execute replace(body, was, 'if p_kind = ''business'' and (exists (select 1 from jsonb_object_keys(p_filters) k where k <> all(array[''from'',''to'']))
      or not (p_filters ? ''from'' and p_filters ? ''to'')) then
    raise exception using errcode = ''22023'', message = ''invalid_export_scope'';
  end if;
  ' || was);

  body := pg_get_functiondef('or_private.workbook_data(text,jsonb,text[])'::regprocedure);
  was := 'if p_kind=''customers'' then';
  if length(body) - length(replace(body, was, '')) <> length(was) then raise exception 'workbook_data changed'; end if;
  execute replace(body, was, 'if p_kind=''business'' then return or_private.business_workbook(p_filters,p_columns); end if;
  ' || was);
end $$;
